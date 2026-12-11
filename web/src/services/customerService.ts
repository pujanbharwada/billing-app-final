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
import type { Customer } from '../types/models';

export async function listCustomers(): Promise<Customer[]> {
  const uid = getCurrentUid();
  if (!uid) return [];

  const q = query(collection(db, 'customers'), where('user_id', '==', uid));
  const snap = await getDocs(q);
  return snap.docs
    .map(d => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) }))
    .sort((a, b) => a.customer_name.localeCompare(b.customer_name));
}

export async function fetchCustomersPage(params: {
  search?: string;
  limit: number;
  offset: number;
}): Promise<Customer[]> {
  const all = await listCustomers();
  const s = params.search?.trim().toLowerCase();
  const filtered = s
    ? all.filter(c => c.customer_name.toLowerCase().includes(s))
    : all;
  return filtered.slice(params.offset, params.offset + params.limit);
}

export async function searchCustomers(
  queryText: string,
  limit = 8,
): Promise<Customer[]> {
  const q = queryText.trim().toLowerCase();
  if (!q) return [];
  const all = await listCustomers();
  return all
    .filter(c => c.customer_name.toLowerCase().startsWith(q))
    .slice(0, limit);
}

export async function createCustomer(
  userId: string,
  name: string,
): Promise<Customer> {
  const trimmed = name.trim();
  const now = new Date().toISOString();
  const ref = await addDoc(collection(db, 'customers'), {
    user_id: userId,
    customer_name: trimmed,
    is_frozen: false,
    created_at: now,
  });
  return {
    id: ref.id,
    user_id: userId,
    customer_name: trimmed,
    is_frozen: false,
    created_at: now,
  };
}

export async function updateCustomerName(
  id: string,
  name: string,
): Promise<void> {
  await updateDoc(doc(db, 'customers', id), {
    customer_name: name.trim(),
  });
}

export async function setFrozen(id: string, isFrozen: boolean): Promise<void> {
  await updateDoc(doc(db, 'customers', id), {
    is_frozen: isFrozen,
  });
}

export async function deleteCustomer(id: string): Promise<void> {
  await deleteDoc(doc(db, 'customers', id));
}

export async function findCustomerByName(name: string): Promise<Customer | null> {
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) return null;
  const all = await listCustomers();
  return all.find(c => c.customer_name.toLowerCase() === trimmed) ?? null;
}

export async function findOrCreateCustomer(
  userId: string,
  name: string,
): Promise<Customer> {
  const trimmed = name.trim();
  const q = query(collection(db, 'customers'), where('user_id', '==', userId));
  const snap = await getDocs(q);
  const existing = snap.docs
    .map(d => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) }))
    .find(c => c.customer_name.toLowerCase() === trimmed.toLowerCase());
  if (existing) return existing;
  return createCustomer(userId, trimmed);
}
