import { collection, getDocs, query, where } from 'firebase/firestore';
import { db, getCurrentUid } from '../lib/firebase';
import type { Bill } from '../types/models';

export type DashboardStats = {
  customers: number;
  items: number;
  bills: number;
  revenueTotal: number;
  revenueThisMonth: number;
  recent: Bill[];
  last7: { label: string; total: number }[];
};

export async function getDashboardStats(): Promise<DashboardStats> {
  const userId = getCurrentUid();
  if (!userId) {
    return {
      customers: 0,
      items: 0,
      bills: 0,
      revenueTotal: 0,
      revenueThisMonth: 0,
      recent: [],
      last7: [],
    };
  }

  const [custSnap, itemsSnap, billsSnap] = await Promise.all([
    getDocs(query(collection(db, 'customers'), where('user_id', '==', userId))),
    getDocs(query(collection(db, 'items'), where('user_id', '==', userId))),
    getDocs(query(collection(db, 'bills'), where('user_id', '==', userId))),
  ]);

  const all = billsSnap.docs
    .map(d => ({ id: d.id, ...(d.data() as Omit<Bill, 'id'>) }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  let revenueTotal = 0;
  let revenueThisMonth = 0;
  for (const b of all) {
    revenueTotal += b.total_amount;
    if (new Date(b.created_at).getTime() >= monthStart) {
      revenueThisMonth += b.total_amount;
    }
  }

  const last7: { label: string; total: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const next = new Date(day.getTime() + 86400000);
    const total = all
      .filter(b => {
        const t = new Date(b.created_at).getTime();
        return t >= day.getTime() && t < next.getTime();
      })
      .reduce((s, b) => s + b.total_amount, 0);
    last7.push({
      label: day.toLocaleDateString(undefined, { weekday: 'short' }),
      total,
    });
  }

  return {
    customers: custSnap.size,
    items: itemsSnap.size,
    bills: billsSnap.size,
    revenueTotal,
    revenueThisMonth,
    recent: all.slice(0, 5),
    last7,
  };
}
