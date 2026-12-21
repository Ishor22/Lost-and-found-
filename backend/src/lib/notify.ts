import { query } from '../db';

export type NotifKind = 'message' | 'listing' | 'moderation' | 'match';

/** In-app notification. A push provider (e.g. FCM) can be hooked in here later. */
export async function notify(userId: string, kind: NotifKind, title: string, body = '',
  refs: { listingId?: string; conversationId?: string } = {}) {
  await query(
    'INSERT INTO notifications (user_id, kind, title, body, listing_id, conversation_id) VALUES ($1,$2,$3,$4,$5,$6)',
    [userId, kind, title, body, refs.listingId ?? null, refs.conversationId ?? null]);
}
