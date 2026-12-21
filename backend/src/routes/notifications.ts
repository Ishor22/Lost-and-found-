import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db';
import { requireAuth, wrap } from '../lib/http';

export const notificationsRouter = Router();

notificationsRouter.get('/', requireAuth, wrap(async (req, res) => {
  const rows = await query(
    `SELECT id, kind, title, body, listing_id, conversation_id, read_at, created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100`, [req.user!.id]);
  const [{ n }] = await query(`SELECT count(*)::int AS n FROM notifications WHERE user_id=$1 AND read_at IS NULL`, [req.user!.id]);
  res.json({ unread: n, items: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body,
    listingId: r.listing_id, conversationId: r.conversation_id, read: !!r.read_at, createdAt: r.created_at })) });
}));

notificationsRouter.post('/read', requireAuth, wrap(async (req, res) => {
  const { ids } = z.object({ ids: z.array(z.string().uuid()).optional() }).parse(req.body ?? {});
  await query(`UPDATE notifications SET read_at = now() WHERE user_id=$1 AND read_at IS NULL AND ($2::uuid[] IS NULL OR id = ANY($2::uuid[]))`, [req.user!.id, ids ?? null]);
  res.status(204).end();
}));
