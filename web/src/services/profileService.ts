import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

export type Role = 'user' | 'admin';

export type Profile = {
  id: string;
  email: string | null;
  role: Role;
  created_at: string;
};

export async function getMyProfile(userId: string): Promise<Profile | null> {
  if (!db) return null;
  const snap = await getDoc(doc(db, 'profiles', userId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as Omit<Profile, 'id'>) };
}
