import { Router } from 'express';
import { adminAuth, adminDb } from '../firebaseAdmin.js';
import { requireAuth, type AuthedRequest } from '../middleware/auth.js';

const router = Router();
const TRIAL_DAYS = 21;

function isConfiguredAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  const raw = process.env.ADMIN_EMAILS || '';
  const list = raw
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

router.post('/bootstrap', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.uid!;
    const email = req.email ?? null;
    const now = new Date();
    const nowIso = now.toISOString();

    const profileRef = adminDb.collection('profiles').doc(uid);
    const subRef = adminDb.collection('subscriptions').doc(uid);

    const [profileSnap, subSnap] = await Promise.all([
      profileRef.get(),
      subRef.get(),
    ]);

    const role = isConfiguredAdmin(email)
      ? 'admin'
      : profileSnap.exists
      ? profileSnap.data()?.role || 'user'
      : 'user';

    let profileData;
    if (!profileSnap.exists) {
      profileData = {
        id: uid,
        email,
        role,
        created_at: nowIso,
      };
      await profileRef.set(profileData);
    } else {
      profileData = profileSnap.data();
      const shouldBeAdmin = isConfiguredAdmin(email);
      if (shouldBeAdmin && profileData?.role !== 'admin') {
        await profileRef.update({ role: 'admin' });
        profileData = { ...profileData, role: 'admin' };
      } else if (!shouldBeAdmin && profileData?.role === 'admin') {
        await profileRef.update({ role: 'user' });
        profileData = { ...profileData, role: 'user' };
      }
    }

    let subData;
    if (!subSnap.exists) {
      const trialEnd = new Date(now.getTime() + TRIAL_DAYS * 86400000).toISOString();
      subData = {
        id: uid,
        user_id: uid,
        trial_start: nowIso,
        trial_end: trialEnd,
        status: 'trial',
        plan: 'trial',
        inventory_enabled: true,
        updated_at: nowIso,
      };
      await subRef.set(subData);
    } else {
      subData = subSnap.data();
    }

    res.json({ profile: profileData, subscription: subData });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not initialize account' });
  }
});

router.post('/mobile-token', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const customToken = await adminAuth.createCustomToken(req.uid!);
    res.json({ customToken });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not issue mobile token' });
  }
});

export default router;
