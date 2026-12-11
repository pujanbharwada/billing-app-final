import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, getCurrentUid } from '../lib/firebase';
import type { Item } from '../types/models';

export async function listItems(userId?: string): Promise<Item[]> {
  const uid = userId || getCurrentUid();
  if (!uid) return [];

  const q = query(collection(db, 'items'), where('user_id', '==', uid));
  const snap = await getDocs(q);
  return snap.docs
    .map(d => ({ id: d.id, ...(d.data() as Omit<Item, 'id'>) }))
    .sort((a, b) => a.item_name.localeCompare(b.item_name));
}

export async function getItemCount(userId?: string): Promise<number> {
  const uid = userId || getCurrentUid();
  if (!uid) return 0;

  const q = query(collection(db, 'items'), where('user_id', '==', uid));
  const snap = await getDocs(q);
  return snap.size;
}

export async function fetchItemsPage(params: {
  search?: string;
  limit: number;
  offset: number;
  userId?: string;
}): Promise<Item[]> {
  const all = await listItems(params.userId);
  const s = params.search?.trim().toLowerCase();
  const filtered = s
    ? all.filter(it => it.item_name.toLowerCase().includes(s))
    : all;
  return filtered.slice(params.offset, params.offset + params.limit);
}

export async function searchItems(
  queryText: string,
  limit = 8,
  userId?: string,
): Promise<Item[]> {
  const q = queryText.trim().toLowerCase();
  if (!q) return [];
  const all = await listItems(userId);
  return all
    .filter(it => it.item_name.toLowerCase().startsWith(q))
    .slice(0, limit);
}

export type ItemStockFields = {
  track_stock?: boolean;
  reorder_level?: number;
  cost_price?: number | null;
};

export async function createItem(
  userId: string,
  name: string,
  defaultRate: number | null = null,
  stock?: ItemStockFields,
): Promise<Item> {
  const trimmed = name.trim();
  const now = new Date().toISOString();
  const payload = {
    user_id: userId,
    item_name: trimmed,
    default_rate: defaultRate,
    track_stock: stock?.track_stock ?? false,
    stock_qty: 0,
    reorder_level: stock?.reorder_level ?? 0,
    cost_price: stock?.cost_price ?? null,
    created_at: now,
  };
  const ref = await addDoc(collection(db, 'items'), payload);
  return { id: ref.id, ...payload };
}

export async function updateItem(
  id: string,
  fields: {
    item_name?: string;
    default_rate?: number | null;
  } & ItemStockFields,
): Promise<void> {
  const uid = getCurrentUid();
  if (!uid) return;
  await updateDoc(doc(db, 'items', id), fields);
}

export async function deleteItem(id: string): Promise<void> {
  const uid = getCurrentUid();
  if (!uid) return;
  await deleteDoc(doc(db, 'items', id));
}

export async function findOrCreateItem(
  userId: string,
  name: string,
  defaultRate: number | null = null,
): Promise<Item> {
  const trimmed = name.trim();
  const all = await listItems(userId);
  const existing = all.find(
    it => it.item_name.toLowerCase() === trimmed.toLowerCase(),
  );
  if (existing) return existing;
  return createItem(userId, trimmed, defaultRate);
}
