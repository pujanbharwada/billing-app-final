import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, getCurrentUid } from '../lib/firebase';
import type { Bill, BillItem, Item, Settings } from '../types/models';
import { BILL_NUMBER_PREFIX } from '../config/constants';

export type BillItemInput = {
  item_name: string;
  qty: number;
  rate: number;
  total: number;
  discount?: number;
  meta?: Record<string, string>;
  item_id?: string | null;
};

export type BillInput = {
  customerId: string | null;
  customerName: string;
  billNumber: string;
  total: number;
  items: BillItemInput[];
  subtotal?: number;
  discountAmount?: number;
  taxPercent?: number;
  taxAmount?: number;
  extra?: Record<string, unknown>;
};

export type BillWithItems = Bill & { items: BillItem[] };

export async function getNextBillNumber(): Promise<string> {
  const uid = getCurrentUid();
  if (!uid) return `${BILL_NUMBER_PREFIX}1001`;

  const bills = await listBills(1000);
  let highest = 1000;
  for (const row of bills) {
    const match = /(\d+)\s*$/.exec(row.bill_number ?? '');
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > highest) highest = n;
    }
  }
  return `${BILL_NUMBER_PREFIX}${highest + 1}`;
}

export async function listBills(limit = 1000): Promise<Bill[]> {
  const uid = getCurrentUid();
  if (!uid) return [];

  const q = query(collection(db, 'bills'), where('user_id', '==', uid));
  const snap = await getDocs(q);
  return snap.docs
    .map(d => ({ id: d.id, ...(d.data() as Omit<Bill, 'id'>) }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}

export async function fetchBillsPage(params: {
  search?: string;
  fromDate?: string;
  toDate?: string;
  limit: number;
  offset: number;
}): Promise<Bill[]> {
  const all = await listBills();
  const s = params.search?.trim().toLowerCase();
  const isValidDate = (d?: string) => d && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const fromMs = isValidDate(params.fromDate)
    ? new Date(`${params.fromDate}T00:00:00`).getTime()
    : null;
  const toMs = isValidDate(params.toDate)
    ? new Date(`${params.toDate}T23:59:59.999`).getTime()
    : null;

  const filtered = all.filter(b => {
    if (s && !b.customer_name.toLowerCase().includes(s)) return false;
    const t = new Date(b.created_at).getTime();
    if (fromMs !== null && t < fromMs) return false;
    if (toMs !== null && t > toMs) return false;
    return true;
  });

  return filtered.slice(params.offset, params.offset + params.limit);
}

export async function searchBills(queryText: string): Promise<Bill[]> {
  const q = queryText.trim().toLowerCase();
  if (!q) return listBills();
  const all = await listBills();
  return all.filter(b => b.customer_name.toLowerCase().includes(q));
}

export async function getBillItems(billId: string): Promise<BillItem[]> {
  const uid = getCurrentUid();
  if (!uid) return [];

  const q = query(
    collection(db, 'bill_items'),
    where('user_id', '==', uid),
    where('bill_id', '==', billId),
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<BillItem, 'id'>) }));
}

export async function getBillWithItems(
  billId: string,
  userId?: string,
): Promise<BillWithItems> {
  const uid = userId || getCurrentUid();
  if (!uid) throw new Error('Not authenticated');

  const billSnap = await getDoc(doc(db, 'bills', billId));
  if (!billSnap.exists()) throw new Error('Bill not found');
  const billData = billSnap.data() as Omit<Bill, 'id'>;
  if (billData.user_id !== uid) throw new Error('Unauthorized');

  const q = query(
    collection(db, 'bill_items'),
    where('user_id', '==', uid),
    where('bill_id', '==', billId),
  );
  const itemsSnap = await getDocs(q);
  const items = itemsSnap.docs.map(d => ({
    id: d.id,
    ...(d.data() as Omit<BillItem, 'id'>),
  }));

  return { id: billSnap.id, ...billData, items };
}

export async function createBill(
  userId: string,
  input: BillInput,
): Promise<Bill> {
  if (!input.items || input.items.length === 0) {
    throw new Error('A bill must have at least one item.');
  }

  const billRef = doc(collection(db, 'bills'));
  const now = new Date().toISOString();
  const billPayload: Omit<Bill, 'id'> = {
    user_id: userId,
    customer_id: input.customerId,
    customer_name: input.customerName,
    bill_number: input.billNumber,
    total_amount: input.total,
    subtotal: input.subtotal ?? input.total,
    discount_amount: input.discountAmount ?? 0,
    tax_percent: input.taxPercent ?? 0,
    tax_amount: input.taxAmount ?? 0,
    extra: input.extra ?? {},
    created_at: now,
  };

  const uniqueItemIds = Array.from(
    new Set(input.items.map(i => i.item_id).filter((id): id is string => Boolean(id))),
  );

  await runTransaction(db, async tx => {
    const itemMap = new Map<string, Item>();
    for (const itemId of uniqueItemIds) {
      const itemSnap = await tx.get(doc(db, 'items', itemId));
      if (itemSnap.exists()) {
        itemMap.set(itemId, { id: itemSnap.id, ...(itemSnap.data() as Omit<Item, 'id'>) });
      }
    }

    tx.set(billRef, { id: billRef.id, ...billPayload });

    const qtyByItem = new Map<string, number>();
    for (const it of input.items) {
      const lineRef = doc(collection(db, 'bill_items'));
      tx.set(lineRef, {
        id: lineRef.id,
        user_id: userId,
        bill_id: billRef.id,
        item_id: it.item_id ?? null,
        item_name: it.item_name,
        qty: it.qty,
        rate: it.rate,
        total: it.total,
        discount: it.discount ?? 0,
        meta: it.meta ?? {},
      });

      if (it.item_id) {
        qtyByItem.set(it.item_id, (qtyByItem.get(it.item_id) ?? 0) + it.qty);
      }
    }

    for (const [itemId, soldQty] of qtyByItem.entries()) {
      const item = itemMap.get(itemId);
      if (item && item.user_id === userId && item.track_stock) {
        const nextStock = (item.stock_qty ?? 0) - soldQty;
        tx.update(doc(db, 'items', itemId), { stock_qty: nextStock });
        const movRef = doc(collection(db, 'stock_movements'));
        tx.set(movRef, {
          id: movRef.id,
          user_id: userId,
          item_id: itemId,
          change: -soldQty,
          reason: 'sale',
          bill_id: billRef.id,
          note: null,
          created_at: now,
        });
      }
    }
  });

  return { id: billRef.id, ...billPayload };
}

export async function updateBill(
  billId: string,
  input: BillInput,
): Promise<void> {
  if (!input.items || input.items.length === 0) {
    throw new Error('A bill must have at least one item.');
  }

  const uid = getCurrentUid();
  if (!uid) throw new Error('Not authenticated');

  const billRef = doc(db, 'bills', billId);
  const oldLinesSnap = await getDocs(
    query(
      collection(db, 'bill_items'),
      where('user_id', '==', uid),
      where('bill_id', '==', billId),
    ),
  );
  const oldLines = oldLinesSnap.docs.map(d => ({
    ref: d.ref,
    data: d.data() as BillItem,
  }));

  const uniqueItemIds = Array.from(
    new Set([
      ...oldLines.map(l => l.data.item_id).filter((id): id is string => Boolean(id)),
      ...input.items.map(i => i.item_id).filter((id): id is string => Boolean(id)),
    ]),
  );

  const now = new Date().toISOString();

  await runTransaction(db, async tx => {
    const billSnap = await tx.get(billRef);
    if (!billSnap.exists()) throw new Error('Bill not found');
    const billData = billSnap.data() as Bill;
    if (billData.user_id !== uid) throw new Error('Unauthorized');

    const itemMap = new Map<string, Item>();
    for (const itemId of uniqueItemIds) {
      const itemSnap = await tx.get(doc(db, 'items', itemId));
      if (itemSnap.exists()) {
        itemMap.set(itemId, { id: itemSnap.id, ...(itemSnap.data() as Omit<Item, 'id'>) });
      }
    }

    const deltaByItem = new Map<string, number>();
    for (const l of oldLines) {
      if (l.data.item_id) {
        deltaByItem.set(
          l.data.item_id,
          (deltaByItem.get(l.data.item_id) ?? 0) + l.data.qty,
        );
      }
    }
    for (const it of input.items) {
      if (it.item_id) {
        deltaByItem.set(
          it.item_id,
          (deltaByItem.get(it.item_id) ?? 0) - it.qty,
        );
      }
    }

    tx.update(billRef, {
      customer_id: input.customerId,
      customer_name: input.customerName,
      bill_number: input.billNumber,
      total_amount: input.total,
      subtotal: input.subtotal ?? input.total,
      discount_amount: input.discountAmount ?? 0,
      tax_percent: input.taxPercent ?? 0,
      tax_amount: input.taxAmount ?? 0,
      extra: input.extra ?? {},
    });

    for (const l of oldLines) {
      tx.delete(l.ref);
    }

    for (const it of input.items) {
      const lineRef = doc(collection(db, 'bill_items'));
      tx.set(lineRef, {
        id: lineRef.id,
        user_id: uid,
        bill_id: billId,
        item_id: it.item_id ?? null,
        item_name: it.item_name,
        qty: it.qty,
        rate: it.rate,
        total: it.total,
        discount: it.discount ?? 0,
        meta: it.meta ?? {},
      });
    }

    for (const [itemId, netChange] of deltaByItem.entries()) {
      if (netChange === 0) continue;
      const item = itemMap.get(itemId);
      if (item && item.user_id === uid && item.track_stock) {
        const nextStock = (item.stock_qty ?? 0) + netChange;
        tx.update(doc(db, 'items', itemId), { stock_qty: nextStock });
        const movRef = doc(collection(db, 'stock_movements'));
        tx.set(movRef, {
          id: movRef.id,
          user_id: uid,
          item_id: itemId,
          change: netChange,
          reason: netChange > 0 ? 'return' : 'sale',
          bill_id: billId,
          note: 'Bill updated',
          created_at: now,
        });
      }
    }
  });
}

export async function deleteBill(billId: string, userId?: string): Promise<void> {
  const uid = userId || getCurrentUid();
  if (!uid) throw new Error('Not authenticated');

  const billRef = doc(db, 'bills', billId);
  const billSnap = await getDoc(billRef);
  if (!billSnap.exists()) throw new Error('Bill not found');

  const currentBill = billSnap.data() as Bill;
  if (currentBill.user_id !== uid) throw new Error('Unauthorized');

  const settingsSnap = await getDoc(doc(db, 'settings', uid));
  const settings = settingsSnap.exists() ? (settingsSnap.data() as Settings) : null;
  if (settings?.store_type === 'medical') {
    throw new Error(
      'Medical store bills cannot be deleted due to regulatory compliance requirements.',
    );
  }

  if (currentBill.created_at) {
    const ageInMs = Date.now() - new Date(currentBill.created_at).getTime();
    const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
    if (ageInMs > maxAgeMs) {
      throw new Error(
        'Bills older than 7 days cannot be deleted for accounting and audit compliance.',
      );
    }
  }

  const linesSnap = await getDocs(
    query(
      collection(db, 'bill_items'),
      where('user_id', '==', uid),
      where('bill_id', '==', billId),
    ),
  );
  const lines = linesSnap.docs.map(d => ({
    ref: d.ref,
    data: d.data() as BillItem,
  }));

  const uniqueItemIds = Array.from(
    new Set(lines.map(l => l.data.item_id).filter((id): id is string => Boolean(id))),
  );
  const now = new Date().toISOString();

  await runTransaction(db, async tx => {
    const itemMap = new Map<string, Item>();
    for (const itemId of uniqueItemIds) {
      const itemSnap = await tx.get(doc(db, 'items', itemId));
      if (itemSnap.exists()) {
        itemMap.set(itemId, { id: itemSnap.id, ...(itemSnap.data() as Omit<Item, 'id'>) });
      }
    }

    const returnByItem = new Map<string, number>();
    for (const l of lines) {
      if (l.data.item_id) {
        returnByItem.set(
          l.data.item_id,
          (returnByItem.get(l.data.item_id) ?? 0) + l.data.qty,
        );
      }
      tx.delete(l.ref);
    }

    for (const [itemId, returnQty] of returnByItem.entries()) {
      const item = itemMap.get(itemId);
      if (item && item.user_id === uid && item.track_stock) {
        tx.update(doc(db, 'items', itemId), {
          stock_qty: (item.stock_qty ?? 0) + returnQty,
        });
        const movRef = doc(collection(db, 'stock_movements'));
        tx.set(movRef, {
          id: movRef.id,
          user_id: uid,
          item_id: itemId,
          change: returnQty,
          reason: 'return',
          bill_id: null,
          note: 'Bill deleted',
          created_at: now,
        });
      }
    }

    tx.delete(billRef);
  });
}

export async function deleteAllBills(userId: string): Promise<void> {
  const settingsSnap = await getDoc(doc(db, 'settings', userId));
  const settings = settingsSnap.exists() ? (settingsSnap.data() as Settings) : null;
  if (settings?.store_type === 'medical') {
    throw new Error(
      'Medical store bills cannot be deleted due to regulatory compliance requirements.',
    );
  }

  const cutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const billsSnap = await getDocs(
    query(collection(db, 'bills'), where('user_id', '==', userId)),
  );
  const recentBills = billsSnap.docs.filter(d => {
    const data = d.data() as Bill;
    return new Date(data.created_at).getTime() >= cutoffMs;
  });

  if (recentBills.length === 0) return;

  const recentIds = new Set(recentBills.map(d => d.id));
  const linesSnap = await getDocs(
    query(collection(db, 'bill_items'), where('user_id', '==', userId)),
  );
  const linesToDelete = linesSnap.docs.filter(d =>
    recentIds.has((d.data() as BillItem).bill_id),
  );

  const refs = [...linesToDelete.map(d => d.ref), ...recentBills.map(d => d.ref)];
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    refs.slice(i, i + 400).forEach(r => batch.delete(r));
    await batch.commit();
  }
}

export type ExpiringLine = {
  id: string;
  item_name: string;
  expiry_date: string;
  batch_no?: string;
  bill_number?: string;
  customer_name?: string;
};

export async function getExpiringBatches(
  daysAhead = 60,
  userId?: string,
): Promise<ExpiringLine[]> {
  const uid = userId || getCurrentUid();
  if (!uid) return [];

  const cutoff = new Date(Date.now() + daysAhead * 86400000)
    .toISOString()
    .slice(0, 10);

  const [linesSnap, billsSnap] = await Promise.all([
    getDocs(query(collection(db, 'bill_items'), where('user_id', '==', uid))),
    getDocs(query(collection(db, 'bills'), where('user_id', '==', uid))),
  ]);

  const billMap = new Map<string, Bill>();
  billsSnap.docs.forEach(d => {
    billMap.set(d.id, { id: d.id, ...(d.data() as Omit<Bill, 'id'>) });
  });

  const expiring: ExpiringLine[] = [];
  for (const d of linesSnap.docs) {
    const line = d.data() as BillItem;
    const exp = line.meta?.expiry_date;
    if (!exp || exp > cutoff) continue;
    const parent = billMap.get(line.bill_id);
    if (!parent) continue;
    expiring.push({
      id: d.id,
      item_name: line.item_name,
      expiry_date: exp,
      batch_no: line.meta?.batch_no,
      bill_number: parent.bill_number,
      customer_name: parent.customer_name,
    });
  }

  return expiring
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))
    .slice(0, 100);
}
