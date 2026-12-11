import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Settings } from '../types/models';

export async function getSettings(userId: string): Promise<Settings | null> {
  const snap = await getDoc(doc(db, 'settings', userId));
  if (!snap.exists()) return null;
  return snap.data() as Settings;
}

export async function ensureSettings(
  userId: string,
  storeType = 'grocery',
): Promise<Settings> {
  const existing = await getSettings(userId);
  if (existing) return existing;

  const created: Settings = {
    user_id: userId,
    store_type: storeType,
    shop_name: null,
    logo_url: null,
    phone: null,
    address: null,
    updated_at: new Date().toISOString(),
  };

  await setDoc(doc(db, 'settings', userId), created);
  return created;
}

export async function saveSettings(
  userId: string,
  patch: Partial<Omit<Settings, 'user_id'>>,
): Promise<Settings> {
  const ref = doc(db, 'settings', userId);
  const existing = await getSettings(userId);
  const next: Settings = {
    user_id: userId,
    store_type: patch.store_type ?? existing?.store_type ?? 'grocery',
    shop_name: patch.shop_name !== undefined ? patch.shop_name : existing?.shop_name ?? null,
    logo_url: patch.logo_url !== undefined ? patch.logo_url : existing?.logo_url ?? null,
    phone: patch.phone !== undefined ? patch.phone : existing?.phone ?? null,
    address: patch.address !== undefined ? patch.address : existing?.address ?? null,
    updated_at: new Date().toISOString(),
  };

  await setDoc(ref, next, { merge: true });
  return next;
}
