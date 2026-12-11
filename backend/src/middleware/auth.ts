import type { Request, Response, NextFunction } from 'express';
import { adminAuth, adminDb } from '../firebaseAdmin.js';

export interface AuthedRequest extends Request {
  uid?: string;
  email?: string | null;
}

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Missing authorization token' });
      return;
    }

    const decoded = await adminAuth.verifyIdToken(token);
    req.uid = decoded.uid;
    req.email = decoded.email ?? null;
    next();
  } catch (err: any) {
    res.status(401).json({ error: err?.message || 'Invalid or expired token' });
  }
}

export async function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    if (!req.uid) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const snap = await adminDb.collection('profiles').doc(req.uid).get();
    const role = snap.exists ? snap.data()?.role : null;
    if (role !== 'admin') {
      res.status(403).json({ error: 'Admin access required' });
      return;
    }

    next();
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Admin check failed' });
  }
}
