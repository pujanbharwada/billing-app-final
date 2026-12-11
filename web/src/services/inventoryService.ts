import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';
import { db, getCurrentUid } from '../lib/firebase';
import type { Item, StockMovement } from '../types/models';

export type StockReason = 'restock' | 'adjustment' | 'return' | 'opening';

export async function adjustStock(
  itemId: string,
  change: number,
  reason: StockReason,
  note?: string,
): Promise<void> {
  const uid = getCurrentUid();
  if (!uid) throw new Error('Not authenticated');

  const itemRef = doc(db, 'items', itemId);
  const movRef = doc(collection(db, 'stock_movements'));
  const now = new Date().toISOString();

  await runTransaction(db, async tx => {
    const snap = await tx.get(itemRef);
    if (!snap.exists()) throw new Error('Item not found');
    const data = snap.data() as Item;
    if (data.user_id !== uid) throw new Error('Not allowed');

    const nextQty = (data.stock_qty ?? 0) + change;
    tx.update(itemRef, { stock_qty: nextQty });
    tx.set(movRef, {
      id: movRef.id,
      user_id: uid,
      item_id: itemId,
      change,
      reason,
      bill_id: null,
      note: note ?? null,
      created_at: now,
    });
  });
}

export async function listLowStock(limit = 1000): Promise<Item[]> {
  const uid = getCurrentUid();
  if (!uid) return [];

  const q = query(collection(db, 'items'), where('user_id', '==', uid));
  const snap = await getDocs(q);
  return snap.docs
    .map(d => ({ id: d.id, ...(d.data() as Omit<Item, 'id'>) }))
    .filter(i => i.track_stock && (i.stock_qty ?? 0) <= (i.reorder_level ?? 0))
    .sort((a, b) => (a.stock_qty ?? 0) - (b.stock_qty ?? 0))
    .slice(0, limit);
}

export async function listMovements(
  itemId: string,
  limit = 50,
): Promise<StockMovement[]> {
  const uid = getCurrentUid();
  if (!uid) return [];

  const q = query(collection(db, 'stock_movements'), where('user_id', '==', uid));
  const snap = await getDocs(q);
  return snap.docs
    .map(d => ({ id: d.id, ...(d.data() as Omit<StockMovement, 'id'>) }))
    .filter(m => m.item_id === itemId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}

export type MovementWithItem = StockMovement & { item_name?: string };

export async function listRecentMovements(limit = 50): Promise<MovementWithItem[]> {
  const uid = getCurrentUid();
  if (!uid) return [];

  const [movSnap, itemsSnap] = await Promise.all([
    getDocs(query(collection(db, 'stock_movements'), where('user_id', '==', uid))),
    getDocs(query(collection(db, 'items'), where('user_id', '==', uid))),
  ]);

  const itemMap = new Map<string, string>();
  itemsSnap.docs.forEach(d => {
    const data = d.data() as Item;
    itemMap.set(d.id, data.item_name);
  });

  return movSnap.docs
    .map(d => {
      const m = { id: d.id, ...(d.data() as Omit<StockMovement, 'id'>) };
      return {
        ...m,
        item_name: itemMap.get(m.item_id),
      };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}

export type ValuationRow = {
  item_id: string;
  item_name: string;
  stock_qty: number;
  reorder_level: number;
  cost_price: number | null;
  value: number;
  low: boolean;
};

export type InventorySummary = {
  rows: ValuationRow[];
  totalValue: number;
  trackedCount: number;
  lowCount: number;
};

export async function getInventorySummary(): Promise<InventorySummary> {
  const uid = getCurrentUid();
  if (!uid) {
    return { rows: [], totalValue: 0, trackedCount: 0, lowCount: 0 };
  }

  const q = query(collection(db, 'items'), where('user_id', '==', uid));
  const snap = await getDocs(q);
  const items = snap.docs
    .map(d => ({ id: d.id, ...(d.data() as Omit<Item, 'id'>) }))
    .filter(i => i.track_stock)
    .sort((a, b) => a.item_name.localeCompare(b.item_name));

  const rows: ValuationRow[] = items.map(i => {
    const qty = i.stock_qty ?? 0;
    const reorder = i.reorder_level ?? 0;
    const cost = i.cost_price ?? null;
    return {
      item_id: i.id,
      item_name: i.item_name,
      stock_qty: qty,
      reorder_level: reorder,
      cost_price: cost,
      value: qty * (cost ?? 0),
      low: qty <= reorder,
    };
  });

  return {
    rows,
    totalValue: rows.reduce((s, r) => s + r.value, 0),
    trackedCount: rows.length,
    lowCount: rows.filter(r => r.low).length,
  };
}
