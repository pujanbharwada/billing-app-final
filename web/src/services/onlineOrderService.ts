import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, getCurrentUid } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import type { Bill, BillItem, Item } from '../types/models';

export type OnlineOrder = {
  id: string;
  order_number: string;
  user_id: string;
  customer_name: string;
  customer_phone?: string;
  customer_address?: string;
  items: Array<{
    item_id: string;
    item_name: string;
    qty: number;
    rate: number;
    total: number;
  }>;
  total_amount: number;
  status: 'pending' | 'accepted' | 'completed';
  completed_at?: string;
  created_at: string;
};

export async function createOnlineOrder(orderData: {
  userId: string;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  items: Array<{
    item_id: string;
    item_name: string;
    qty: number;
    rate: number;
    total: number;
  }>;
  totalAmount: number;
}): Promise<OnlineOrder> {
  const res = await apiFetch<{ order: OnlineOrder }>(
    `/api/store/${orderData.userId}/orders`,
    {
      method: 'POST',
      body: JSON.stringify({
        customerName: orderData.customerName,
        customerPhone: orderData.customerPhone,
        customerAddress: orderData.customerAddress,
        items: orderData.items,
        totalAmount: orderData.totalAmount,
      }),
    },
    false,
  );
  return res.order;
}

export async function deleteOnlineOrder(orderId: string): Promise<void> {
  const uid = getCurrentUid();
  if (!uid) return;
  try {
    const linesSnap = await getDocs(
      query(
        collection(db, 'bill_items'),
        where('user_id', '==', uid),
        where('bill_id', '==', orderId),
      ),
    );
    await Promise.all(linesSnap.docs.map(d => deleteDoc(d.ref)));
    await deleteDoc(doc(db, 'bills', orderId));
  } catch (e) {
    console.error('Error deleting completed online order:', e);
  }
}

export async function fetchOnlineOrders(userId: string): Promise<OnlineOrder[]> {
  const q = query(collection(db, 'bills'), where('user_id', '==', userId));
  const snap = await getDocs(q);
  const bills = snap.docs
    .map(d => ({ id: d.id, ...(d.data() as Omit<Bill, 'id'>) }))
    .filter(b => b.extra && (b.extra as any).is_online_order)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  if (bills.length === 0) return [];

  const nowMs = Date.now();
  const FIVE_MINUTES_MS = 5 * 60 * 1000;
  const expiredIds: string[] = [];

  const activeBills = bills.filter(b => {
    const extra = (b.extra as any) || {};
    if (extra.order_status === 'completed' && extra.completed_at) {
      const completedMs = new Date(extra.completed_at).getTime();
      if (nowMs - completedMs >= FIVE_MINUTES_MS) {
        expiredIds.push(b.id);
        return false;
      }
    }
    return true;
  });

  if (expiredIds.length > 0) {
    await Promise.allSettled(expiredIds.map(id => deleteOnlineOrder(id)));
  }

  if (activeBills.length === 0) return [];

  const activeIds = new Set(activeBills.map(b => b.id));
  const linesSnap = await getDocs(
    query(collection(db, 'bill_items'), where('user_id', '==', userId)),
  );

  const itemsMap: Record<string, OnlineOrder['items']> = {};
  for (const d of linesSnap.docs) {
    const it = d.data() as BillItem;
    if (!activeIds.has(it.bill_id)) continue;
    if (!itemsMap[it.bill_id]) itemsMap[it.bill_id] = [];
    itemsMap[it.bill_id].push({
      item_id: it.item_id || '',
      item_name: it.item_name,
      qty: it.qty,
      rate: it.rate,
      total: it.total,
    });
  }

  return activeBills.map(b => {
    const extra = (b.extra as any) || {};
    const resolvedItems =
      itemsMap[b.id] && itemsMap[b.id].length > 0
        ? itemsMap[b.id]
        : (extra.order_items || []);
    return {
      id: b.id,
      order_number: b.bill_number,
      user_id: b.user_id,
      customer_name: b.customer_name,
      customer_phone: extra.customer_phone || '',
      customer_address: extra.patient_address || '',
      items: resolvedItems,
      total_amount: b.total_amount,
      status: extra.order_status || 'pending',
      completed_at: extra.completed_at,
      created_at: b.created_at,
    };
  });
}

export async function updateOrderStatus(
  orderId: string,
  status: 'pending' | 'accepted' | 'completed',
): Promise<void> {
  const ref = doc(db, 'bills', orderId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const bill = snap.data() as Bill;
  const currentExtra = (bill.extra as Record<string, unknown>) || {};
  const updatedExtra: Record<string, unknown> = {
    ...currentExtra,
    order_status: status,
  };
  if (status === 'completed' && !updatedExtra.completed_at) {
    updatedExtra.completed_at = new Date().toISOString();
  }
  await updateDoc(ref, { extra: updatedExtra });
}

export async function deductInventoryForOrder(
  items: Array<{ item_id: string; qty: number }>,
): Promise<void> {
  const uid = getCurrentUid();
  if (!uid) return;

  const now = new Date().toISOString();
  const results = await Promise.allSettled(
    items
      .filter(it => it.item_id)
      .map(async it => {
        const itemRef = doc(db, 'items', it.item_id);
        await runTransaction(db, async tx => {
          const snap = await tx.get(itemRef);
          if (!snap.exists()) return;
          const item = snap.data() as Item;
          if (item.user_id !== uid) return;

          const currentStock = item.stock_qty ?? 0;
          const newStock = Math.max(0, currentStock - it.qty);
          tx.update(itemRef, { stock_qty: newStock });

          if (item.track_stock) {
            const movRef = doc(collection(db, 'stock_movements'));
            tx.set(movRef, {
              id: movRef.id,
              item_id: it.item_id,
              user_id: uid,
              change: -it.qty,
              reason: 'sale',
              bill_id: null,
              note: 'Online order stock deduction',
              created_at: now,
            });
          }
        });
      }),
  );

  const failures = results.filter(r => r.status === 'rejected');
  if (failures.length > 0) {
    console.warn(`${failures.length} inventory deductions failed`);
  }
}

export async function acceptAndDeductInventory(
  orderId: string,
  items: Array<{ item_id: string; qty: number }>,
): Promise<void> {
  await updateOrderStatus(orderId, 'accepted');
  await deductInventoryForOrder(items);
}
