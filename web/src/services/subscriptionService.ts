import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { apiFetch } from '../lib/api';
import type { Subscription, SubscriptionPayment } from '../types/models';

export type SubStatus = 'frozen' | 'trial' | 'active' | 'expired';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export type PlanKey = 'trial' | '1m' | '3m' | '6m' | '1y' | 'permanent';

export const PLANS: {
  key: PlanKey;
  label: string;
  days: number | null;
  status: 'trial' | 'active';
  price: number;
  popular?: boolean;
  adminOnly?: boolean;
}[] = [
  { key: 'trial', label: '21-Day Free Trial', days: 21, status: 'trial', price: 0 },
  { key: '1m', label: '1 Month Plan', days: 30, status: 'active', price: 800 },
  { key: '3m', label: '3 Months Plan', days: 90, status: 'active', price: 2400 },
  { key: '6m', label: '6 Months Plan', days: 180, status: 'active', price: 4800 },
  { key: '1y', label: '1 Year Plan', days: 365, status: 'active', price: 9600, popular: true },
  { key: 'permanent', label: 'Permanent Plan', days: null, status: 'active', price: 0, adminOnly: true },
];

export function planLabel(key: string | null | undefined): string {
  return PLANS.find(p => p.key === key)?.label ?? '—';
}

export async function getSubscription(userId: string): Promise<Subscription | null> {
  const snap = await getDoc(doc(db, 'subscriptions', userId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...(snap.data() as Omit<Subscription, 'id'>) };
}

export function computeStatus(sub: Subscription | null): {
  status: SubStatus;
  daysLeft: number;
} {
  if (!sub) return { status: 'expired', daysLeft: 0 };
  if (sub.status === 'frozen') return { status: 'frozen', daysLeft: 0 };
  if (sub.status === 'active' && !sub.trial_end) {
    return { status: 'active', daysLeft: -1 };
  }
  if (!sub.trial_end) return { status: 'expired', daysLeft: 0 };

  const endMs = new Date(sub.trial_end).getTime();
  if (!Number.isFinite(endMs)) return { status: 'expired', daysLeft: 0 };

  const msLeft = endMs - Date.now();
  if (msLeft <= 0) return { status: 'expired', daysLeft: 0 };

  const daysLeft = Math.max(0, Math.round(msLeft / MS_PER_DAY));
  return { status: sub.status === 'active' ? 'active' : 'trial', daysLeft };
}

export function isAppUsable(sub: Subscription | null): boolean {
  const { status } = computeStatus(sub);
  return status === 'trial' || status === 'active';
}

export async function submitSubscriptionPayment(
  userId: string,
  userEmail: string,
  planKey: string,
  amount: number,
): Promise<void> {
  const now = new Date().toISOString();
  await addDoc(collection(db, 'subscription_payments'), {
    user_id: userId,
    user_email: userEmail,
    plan_key: planKey,
    amount,
    status: 'pending',
    created_at: now,
    updated_at: now,
  });
}

export async function getUserPendingPayment(
  userId: string,
): Promise<SubscriptionPayment | null> {
  try {
    const q = query(
      collection(db, 'subscription_payments'),
      where('user_id', '==', userId),
    );
    const snap = await getDocs(q);
    const pending = snap.docs
      .map(d => ({ id: d.id, ...(d.data() as Omit<SubscriptionPayment, 'id'>) }))
      .filter(p => p.status === 'pending')
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return pending[0] ?? null;
  } catch {
    return null;
  }
}

export async function getPendingSubscriptionRequests(): Promise<SubscriptionPayment[]> {
  try {
    const res = await apiFetch<{ payments: SubscriptionPayment[] }>(
      '/api/admin/subscription-payments',
    );
    return res.payments ?? [];
  } catch {
    return [];
  }
}

export async function approveSubscriptionRequest(
  paymentId: string,
  userId: string,
  planKey: string,
): Promise<void> {
  await apiFetch(`/api/admin/subscription-payments/${paymentId}/approve`, {
    method: 'POST',
    body: JSON.stringify({ userId, planKey }),
  });
}

export async function rejectSubscriptionRequest(paymentId: string): Promise<void> {
  await apiFetch(`/api/admin/subscription-payments/${paymentId}/reject`, {
    method: 'POST',
  });
}

export async function clearAllPendingSubscriptionRequests(): Promise<void> {
  await apiFetch('/api/admin/subscription-payments/clear', {
    method: 'POST',
  });
}
