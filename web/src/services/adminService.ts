import { apiFetch } from '../lib/api';
import type { Subscription } from '../types/models';
import type { Profile } from './profileService';
import { type PlanKey } from './subscriptionService';

export type AdminUserRow = Profile & { subscription: Subscription | null };

export async function listAllUsers(): Promise<AdminUserRow[]> {
  const res = await apiFetch<{ users: AdminUserRow[] }>('/api/admin/users');
  return res.users ?? [];
}

export async function unfreezeUser(userId: string): Promise<void> {
  return setSubscriptionPlan(userId, 'trial');
}

export async function setSubscriptionPlan(
  userId: string,
  planKey: PlanKey,
): Promise<void> {
  await apiFetch(`/api/admin/users/${userId}/plan`, {
    method: 'POST',
    body: JSON.stringify({ planKey }),
  });
}

export async function freezeUser(userId: string): Promise<void> {
  await apiFetch(`/api/admin/users/${userId}/freeze`, {
    method: 'POST',
  });
}

export async function deleteUserAccount(userId: string): Promise<void> {
  await apiFetch(`/api/admin/users/${userId}`, {
    method: 'DELETE',
  });
}
