import { Router } from 'express';
import { adminAuth, adminDb } from '../firebaseAdmin.js';
import { requireAdmin, requireAuth, type AuthedRequest } from '../middleware/auth.js';

const router = Router();

const PLANS: Record<string, { days: number | null; status: 'trial' | 'active' }> = {
  trial: { days: 21, status: 'trial' },
  '1m': { days: 30, status: 'active' },
  '3m': { days: 90, status: 'active' },
  '6m': { days: 180, status: 'active' },
  '1y': { days: 365, status: 'active' },
  permanent: { days: null, status: 'active' },
};

async function deleteCollectionByUser(collectionName: string, userId: string) {
  while (true) {
    const snap = await adminDb
      .collection(collectionName)
      .where('user_id', '==', userId)
      .limit(400)
      .get();
    if (snap.empty) break;
    const batch = adminDb.batch();
    snap.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
  }
}

router.use(requireAuth, requireAdmin);

router.get('/users', async (_req, res) => {
  try {
    const [profilesSnap, subsSnap] = await Promise.all([
      adminDb.collection('profiles').get(),
      adminDb.collection('subscriptions').get(),
    ]);

    const subMap = new Map<string, Record<string, unknown>>();
    subsSnap.docs.forEach(doc => {
      const data = doc.data();
      const uid = String(data.user_id || doc.id);
      subMap.set(uid, { id: doc.id, ...data });
    });

    const users = profilesSnap.docs
      .map(doc => {
        const data = doc.data();
        const id = String(data.id || doc.id);
        return {
          ...data,
          id,
          subscription: subMap.get(id) ?? null,
        };
      })
      .sort((a: any, b: any) =>
        String(b.created_at || '').localeCompare(String(a.created_at || '')),
      );

    res.json({ users });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not load users' });
  }
});

router.post('/users/:userId/plan', async (req, res) => {
  try {
    const { userId } = req.params;
    const { planKey } = req.body as { planKey?: string };
    const plan = planKey ? PLANS[planKey] : undefined;
    if (!plan) {
      res.status(400).json({ error: 'Unknown plan' });
      return;
    }

    const now = new Date();
    const end =
      plan.days !== null ? new Date(now.getTime() + plan.days * 86400000).toISOString() : null;

    await adminDb.collection('subscriptions').doc(userId).set(
      {
        id: userId,
        user_id: userId,
        status: plan.status,
        plan: planKey,
        trial_start: now.toISOString(),
        trial_end: end,
        inventory_enabled: true,
        updated_at: now.toISOString(),
      },
      { merge: true },
    );

    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not update plan' });
  }
});

router.post('/users/:userId/freeze', async (req, res) => {
  try {
    const { userId } = req.params;
    await adminDb.collection('subscriptions').doc(userId).set(
      {
        id: userId,
        user_id: userId,
        status: 'frozen',
        updated_at: new Date().toISOString(),
      },
      { merge: true },
    );
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not freeze user' });
  }
});

router.delete('/users/:userId', async (req: AuthedRequest, res) => {
  try {
    const { userId } = req.params;
    if (userId === req.uid) {
      res.status(400).json({ error: 'Cannot delete your own admin account' });
      return;
    }

    await Promise.all([
      deleteCollectionByUser('stock_movements', userId),
      deleteCollectionByUser('bill_items', userId),
      deleteCollectionByUser('bills', userId),
      deleteCollectionByUser('items', userId),
      deleteCollectionByUser('customers', userId),
      deleteCollectionByUser('subscription_payments', userId),
    ]);

    await Promise.all([
      adminDb.collection('settings').doc(userId).delete(),
      adminDb.collection('subscriptions').doc(userId).delete(),
      adminDb.collection('profiles').doc(userId).delete(),
    ]);

    try {
      await adminAuth.deleteUser(userId);
    } catch (authErr: any) {
      if (authErr?.code !== 'auth/user-not-found') {
        throw authErr;
      }
    }

    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not delete user' });
  }
});

router.get('/subscription-payments', async (_req, res) => {
  try {
    const snap = await adminDb
      .collection('subscription_payments')
      .where('status', '==', 'pending')
      .get();

    const payments = snap.docs
      .map(doc => ({ id: doc.id, ...doc.data() }))
      .sort((a: any, b: any) =>
        String(b.created_at || '').localeCompare(String(a.created_at || '')),
      );

    res.json({ payments });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not load payments' });
  }
});

router.post('/subscription-payments/:paymentId/approve', async (req, res) => {
  try {
    const { paymentId } = req.params;
    const { userId, planKey } = req.body as { userId?: string; planKey?: string };

    if (!userId || !planKey || !PLANS[planKey]) {
      res.status(400).json({ error: 'Invalid payment approval payload' });
      return;
    }

    const plan = PLANS[planKey];
    const subRef = adminDb.collection('subscriptions').doc(userId);
    const subSnap = await subRef.get();
    const existing = subSnap.exists ? subSnap.data() : null;

    let baseMs = Date.now();
    if (
      existing &&
      existing.status === 'active' &&
      existing.plan !== 'trial' &&
      existing.trial_end
    ) {
      const currentEndMs = new Date(existing.trial_end).getTime();
      if (Number.isFinite(currentEndMs) && currentEndMs > Date.now()) {
        baseMs = currentEndMs;
      }
    }

    const trialEndIso =
      plan.days !== null ? new Date(baseMs + plan.days * 86400000).toISOString() : null;

    await subRef.set(
      {
        id: userId,
        user_id: userId,
        status: 'active',
        plan: planKey,
        trial_end: trialEndIso,
        inventory_enabled: true,
        updated_at: new Date().toISOString(),
      },
      { merge: true },
    );

    await adminDb.collection('subscription_payments').doc(paymentId).delete();
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not approve request' });
  }
});

router.post('/subscription-payments/:paymentId/reject', async (req, res) => {
  try {
    const { paymentId } = req.params;
    await adminDb.collection('subscription_payments').doc(paymentId).delete();
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not reject request' });
  }
});

router.post('/subscription-payments/clear', async (_req, res) => {
  try {
    const snap = await adminDb
      .collection('subscription_payments')
      .where('status', '==', 'pending')
      .get();

    if (!snap.empty) {
      const batch = adminDb.batch();
      snap.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
    }
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not clear requests' });
  }
});

export default router;
