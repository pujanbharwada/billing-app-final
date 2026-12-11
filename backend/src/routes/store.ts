import { Router } from 'express';
import { adminDb } from '../firebaseAdmin.js';

const router = Router();

function generateOrderNumber(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `ORD-${ts}-${rand}`;
}

router.get('/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const [settingsSnap, itemsSnap] = await Promise.all([
      adminDb.collection('settings').doc(userId).get(),
      adminDb.collection('items').where('user_id', '==', userId).get(),
    ]);

    const settings = settingsSnap.exists ? settingsSnap.data() : null;
    const items = itemsSnap.docs
      .map(doc => ({ id: doc.id, ...doc.data() }))
      .sort((a: any, b: any) =>
        String(a.item_name || '').localeCompare(String(b.item_name || '')),
      );

    res.json({ settings, items });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not load storefront' });
  }
});

router.post('/:userId/orders', async (req, res) => {
  try {
    const { userId } = req.params;
    const { customerName, customerPhone, customerAddress, items, totalAmount } = req.body as {
      customerName?: string;
      customerPhone?: string;
      customerAddress?: string;
      items?: Array<{
        item_id?: string | null;
        item_name: string;
        qty: number;
        rate: number;
        total: number;
      }>;
      totalAmount?: number;
    };

    if (!customerName?.trim() || !Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Customer name and at least one item are required' });
      return;
    }

    const orderNumber = generateOrderNumber();
    const now = new Date().toISOString();

    const formattedItems = items.map(it => {
      const qty = Number(it.qty) || 1;
      const rate = Number(it.rate) || 0;
      return {
        item_id: it.item_id || '',
        item_name: it.item_name,
        qty,
        rate,
        total: Number(it.total) || rate * qty,
      };
    });

    const computedTotal =
      typeof totalAmount === 'number' && Number.isFinite(totalAmount)
        ? totalAmount
        : formattedItems.reduce((sum, i) => sum + i.total, 0);

    const billRef = adminDb.collection('bills').doc();
    const batch = adminDb.batch();

    batch.set(billRef, {
      id: billRef.id,
      user_id: userId,
      customer_id: null,
      customer_name: customerName.trim(),
      bill_number: orderNumber,
      subtotal: computedTotal,
      discount_amount: 0,
      tax_percent: 0,
      tax_amount: 0,
      total_amount: computedTotal,
      created_at: now,
      extra: {
        is_online_order: true,
        order_status: 'pending',
        customer_phone: customerPhone?.trim() || '',
        patient_address: customerAddress?.trim() || '',
        order_items: formattedItems,
      },
    });

    for (const it of formattedItems) {
      const lineRef = adminDb.collection('bill_items').doc();
      batch.set(lineRef, {
        id: lineRef.id,
        user_id: userId,
        bill_id: billRef.id,
        item_id: it.item_id || null,
        item_name: it.item_name,
        qty: it.qty,
        rate: it.rate,
        total: it.total,
        discount: 0,
      });
    }

    await batch.commit();

    res.status(201).json({
      order: {
        id: billRef.id,
        order_number: orderNumber,
        user_id: userId,
        customer_name: customerName.trim(),
        customer_phone: customerPhone?.trim() || '',
        customer_address: customerAddress?.trim() || '',
        items: formattedItems,
        total_amount: computedTotal,
        status: 'pending',
        created_at: now,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Could not place order' });
  }
});

export default router;
