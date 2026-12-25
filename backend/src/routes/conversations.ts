import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { query } from '../db';
import { HttpError, requireAuth, wrap } from '../lib/http';
import { PgRateLimitStore } from '../lib/rateLimitStore';
import { notify } from '../lib/notify';

export const conversationsRouter = Router();
export const listingMessagesRouter = Router({ mergeParams: true });

const msgLimiter = rateLimit({
  windowMs: 60_000, limit: Number(process.env.MESSAGE_RATE_LIMIT ?? 20), standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anon', store: new PgRateLimitStore('msg'), validate: { keyGeneratorIpFallback: false },
  message: { error: 'You are sending messages too quickly.', code: 'rate_limited' },
});
const bodySchema = z.object({ body: z.string().trim().min(1, 'Message is empty').max(1000) });
const uuid = z.string().uuid();

async function isBlocked(a: string, b: string): Promise<boolean> {
  const r = await query('SELECT 1 FROM blocks WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)', [a, b]);
  return r.length > 0;
}

/** Loads a conversation only if the caller is a participant; otherwise 404 (no existence leak). */
async function participantConversation(id: string, userId: string) {
  if (!uuid.safeParse(id).success) throw new HttpError(404, 'Conversation not found');
  const [c] = await query('SELECT * FROM conversations WHERE id = $1 AND (owner_id = $2 OR initiator_id = $2)', [id, userId]);
  if (!c) throw new HttpError(404, 'Conversation not found');
  return c;
}
const otherOf = (c: any, me: string): string => (c.owner_id === me ? c.initiator_id : c.owner_id);

// The caller's own conversation about a listing, so "Message" continues it instead of starting an empty one.
listingMessagesRouter.get('/', requireAuth, wrap(async (req, res) => {
  const listingId = String((req.params as any).id);
  if (!uuid.safeParse(listingId).success) throw new HttpError(404, 'Listing not found');
  const [c] = await query('SELECT id FROM conversations WHERE listing_id = $1 AND initiator_id = $2', [listingId, req.user!.id]);
  res.json({ conversationId: c?.id ?? null });
}));

// Start a conversation about a listing (first message included).
listingMessagesRouter.post('/', requireAuth, msgLimiter, wrap(async (req, res) => {
  const listingId = String((req.params as any).id);
  const { body } = bodySchema.parse(req.body);
  if (!uuid.safeParse(listingId).success) throw new HttpError(404, 'Listing not found');
  const [l] = await query(`SELECT id, owner_id, title, status, contact_pref, is_demo FROM listings WHERE id=$1 AND deleted_at IS NULL AND removed_at IS NULL`, [listingId]);
  if (!l) throw new HttpError(404, 'Listing not found');
  if (l.is_demo) throw new HttpError(400, 'This is a demo listing. There is nobody to contact.', 'demo');
  if (l.owner_id === req.user!.id) throw new HttpError(400, 'You cannot message yourself about your own listing', 'validation');
  if (l.contact_pref === 'phone') throw new HttpError(403, 'This poster prefers to be contacted by phone', 'messages_disabled');
  if (await isBlocked(req.user!.id, l.owner_id)) throw new HttpError(403, 'You cannot message this user', 'blocked');

  const [conv] = await query(
    `INSERT INTO conversations (listing_id, owner_id, initiator_id) VALUES ($1,$2,$3)
     ON CONFLICT (listing_id, initiator_id) DO UPDATE SET last_message_at = now() RETURNING *`, [l.id, l.owner_id, req.user!.id]);
  const msg = await insertMessage(conv, req.user!.id, body, l.title);
  res.status(201).json({ conversationId: conv.id, message: msg });
}));

async function insertMessage(conv: any, senderId: string, body: string, listingTitle?: string) {
  const [m] = await query('INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1,$2,$3) RETURNING id, body, created_at', [conv.id, senderId, body]);
  await query('UPDATE conversations SET last_message_at = now() WHERE id = $1', [conv.id]);
  const recipient = otherOf(conv, senderId);
  const unread = await query(`SELECT 1 FROM notifications WHERE user_id=$1 AND conversation_id=$2 AND kind='message' AND read_at IS NULL`, [recipient, conv.id]);
  if (!unread.length) { // one unread alert per conversation avoids notification spam
    let title = listingTitle;
    if (!title) title = (await query('SELECT title FROM listings WHERE id=$1', [conv.listing_id]))[0]?.title;
    await notify(recipient, 'message', 'New private message', `About "${title}"`, { conversationId: conv.id, listingId: conv.listing_id });
  }
  return { id: m.id, body: m.body, createdAt: m.created_at, mine: true };
}

conversationsRouter.get('/', requireAuth, wrap(async (req, res) => {
  const me = req.user!.id;
  const rows = await query(
    `SELECT c.id, c.listing_id, c.last_message_at, li.title AS listing_title, li.thumb_key,
            u.display_name AS other_name,
            (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY created_at DESC LIMIT 1) AS last_body,
            (SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> $1 AND m.read_at IS NULL) AS unread,
            EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = $1 AND b.blocked_id = u.id) AS blocked_by_me
       FROM conversations c
       JOIN listings li ON li.id = c.listing_id
       JOIN users u ON u.id = CASE WHEN c.owner_id = $1 THEN c.initiator_id ELSE c.owner_id END
      WHERE c.owner_id = $1 OR c.initiator_id = $1
      ORDER BY c.last_message_at DESC LIMIT 100`, [me]);
  res.json({ items: rows.map((r) => ({
    id: r.id, listingId: r.listing_id, listingTitle: r.listing_title, otherName: r.other_name,
    lastMessage: r.last_body, lastMessageAt: r.last_message_at, unread: r.unread, blockedByMe: r.blocked_by_me,
  })) });
}));

conversationsRouter.get('/:id/messages', requireAuth, wrap(async (req, res) => {
  const me = req.user!.id;
  const c = await participantConversation(String(req.params.id), me);
  const after = req.query.after ? z.string().datetime().parse(req.query.after) : null;
  await query('UPDATE messages SET read_at = now() WHERE conversation_id=$1 AND sender_id <> $2 AND read_at IS NULL', [c.id, me]);
  await query(`UPDATE notifications SET read_at = now() WHERE user_id=$1 AND conversation_id=$2 AND kind='message' AND read_at IS NULL`, [me, c.id]);
  const rows = await query(
    `SELECT * FROM (SELECT id, sender_id, body, created_at FROM messages WHERE conversation_id=$1 AND ($2::timestamptz IS NULL OR created_at > $2)
       ORDER BY created_at DESC LIMIT 500) latest ORDER BY created_at`, [c.id, after]);
  const [info] = await query(
    `SELECT li.id, li.title, u.display_name AS other_name FROM listings li, users u WHERE li.id=$1 AND u.id=$2`, [c.listing_id, otherOf(c, me)]);
  res.json({ listingId: info.id, listingTitle: info.title, otherName: info.other_name,
    blocked: await isBlocked(me, otherOf(c, me)),
    items: rows.map((m) => ({ id: m.id, body: m.body, createdAt: m.created_at, mine: m.sender_id === me })) });
}));

conversationsRouter.post('/:id/messages', requireAuth, msgLimiter, wrap(async (req, res) => {
  const me = req.user!.id;
  const c = await participantConversation(String(req.params.id), me);
  const { body } = bodySchema.parse(req.body);
  if (await isBlocked(me, otherOf(c, me))) throw new HttpError(403, 'You cannot message this user', 'blocked');
  res.status(201).json({ message: await insertMessage(c, me, body) });
}));

conversationsRouter.post('/:id/block', requireAuth, wrap(async (req, res) => {
  const c = await participantConversation(String(req.params.id), req.user!.id);
  await query('INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user!.id, otherOf(c, req.user!.id)]);
  res.status(204).end();
}));
conversationsRouter.delete('/:id/block', requireAuth, wrap(async (req, res) => {
  const c = await participantConversation(String(req.params.id), req.user!.id);
  await query('DELETE FROM blocks WHERE blocker_id=$1 AND blocked_id=$2', [req.user!.id, otherOf(c, req.user!.id)]);
  res.status(204).end();
}));

conversationsRouter.post('/:id/report', requireAuth, wrap(async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
  const c = await participantConversation(String(req.params.id), req.user!.id);
  await query(`INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES ($1,'user',$2,$3)`,
    [req.user!.id, otherOf(c, req.user!.id), `[conversation ${c.id}] ${reason}`]);
  res.status(201).json({ ok: true });
}));
