import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db';
import { HttpError, requireAdmin, wrap } from '../lib/http';
import { LISTING_JOINS, LISTING_SELECT, listingView } from '../lib/listingView';
import { deleteAllDemoListings } from '../lib/demo';
import { notify } from '../lib/notify';
import { _internal, setListingStatus, updateListing } from './listings';

export const adminRouter = Router();
adminRouter.use(requireAdmin);
const uuid = z.string().uuid();
const escLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');

adminRouter.get('/stats', wrap(async (_req, res) => {
  const [s] = await query(`SELECT
    (SELECT count(*)::int FROM users WHERE NOT is_demo) AS users,
    (SELECT count(*)::int FROM users WHERE suspended_at IS NOT NULL) AS suspended_users,
    (SELECT count(*)::int FROM listings WHERE deleted_at IS NULL AND NOT is_demo AND type='lost') AS lost_total,
    (SELECT count(*)::int FROM listings WHERE deleted_at IS NULL AND NOT is_demo AND type='found') AS found_total,
    (SELECT count(*)::int FROM listings WHERE deleted_at IS NULL AND NOT is_demo AND status='active' AND removed_at IS NULL) AS active_listings,
    (SELECT count(*)::int FROM listings WHERE deleted_at IS NULL AND NOT is_demo AND status='returned') AS returned_listings,
    (SELECT count(*)::int FROM listings WHERE deleted_at IS NULL AND NOT is_demo AND removed_at IS NOT NULL) AS removed_listings,
    (SELECT count(*)::int FROM reports WHERE status='open') AS open_reports,
    (SELECT count(*)::int FROM listings WHERE NOT is_demo AND created_at > now() - interval '7 days') AS listings_last_7_days,
    (SELECT count(*)::int FROM listings WHERE deleted_at IS NULL AND is_demo AND type='found') AS demo_found,
    (SELECT count(*)::int FROM listings WHERE deleted_at IS NULL AND is_demo AND type='lost') AS demo_lost`);
  res.json({ stats: s });
}));

adminRouter.get('/users', wrap(async (req, res) => {
  const q = z.object({ q: z.string().trim().max(80).optional(), page: z.coerce.number().int().min(1).default(1) }).parse(req.query);
  const like = q.q ? `%${escLike(q.q)}%` : null;
  const rows = await query(
    `SELECT u.id, u.email, u.display_name, u.phone, u.role, u.suspended_at, u.suspended_reason, u.created_at,
            (SELECT count(*)::int FROM listings l WHERE l.owner_id = u.id AND l.deleted_at IS NULL) AS listings
       FROM users u WHERE NOT u.is_demo AND ($1::text IS NULL OR u.email ILIKE $1 OR u.display_name ILIKE $1)
      ORDER BY u.created_at DESC LIMIT 50 OFFSET $2`, [like, (q.page - 1) * 50]);
  res.json({ items: rows.map((u) => ({ id: u.id, email: u.email, displayName: u.display_name, phone: u.phone, role: u.role,
    suspended: !!u.suspended_at, suspendedReason: u.suspended_reason, listings: u.listings, createdAt: u.created_at })) });
}));

adminRouter.post('/users/:id/suspend', wrap(async (req, res) => {
  const id = String(req.params.id);
  const b = z.object({ suspended: z.boolean(), reason: z.string().trim().max(300).optional() }).parse(req.body);
  if (!uuid.safeParse(id).success) throw new HttpError(404, 'User not found');
  if (id === req.user!.id) throw new HttpError(400, 'You cannot suspend yourself', 'validation');
  const rows = await query(
    `UPDATE users SET suspended_at = CASE WHEN $2::boolean THEN now() ELSE NULL END, suspended_reason = CASE WHEN $2::boolean THEN $3 ELSE NULL END
      WHERE id = $1 AND role <> 'admin' RETURNING id`, [id, b.suspended, b.reason ?? null]);
  if (!rows.length) throw new HttpError(404, 'User not found (or is an admin)');
  if (b.suspended) await query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
  res.json({ ok: true });
}));

adminRouter.get('/listings', wrap(async (req, res) => {
  const q = z.object({
    type: z.enum(['lost', 'found']).optional(), status: z.enum(['active', 'returned', 'closed']).optional(),
    removed: z.enum(['true', 'false']).optional(), demo: z.enum(['true', 'false']).optional(), q: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(1).default(1),
  }).parse(req.query);
  const like = q.q ? `%${escLike(q.q)}%` : null;
  const rows = await query(
    `SELECT ${LISTING_SELECT}, u.email AS owner_email, NULL::float AS distance_km FROM listings li ${LISTING_JOINS}
      WHERE li.deleted_at IS NULL AND ($1::text IS NULL OR li.type=$1) AND ($2::text IS NULL OR li.status=$2)
        AND ($3::boolean IS NULL OR (li.removed_at IS NOT NULL) = $3::boolean)
        AND ($4::text IS NULL OR li.title ILIKE $4 OR u.email ILIKE $4)
        AND ($6::boolean IS NULL OR li.is_demo = $6::boolean)
      ORDER BY li.created_at DESC LIMIT 50 OFFSET $5`,
    [q.type ?? null, q.status ?? null, q.removed ?? null, like, (q.page - 1) * 50, q.demo ?? null]);
  res.json({ items: rows.map((r) => ({ ...listingView(r, req.user), ownerEmail: r.owner_email })) });
}));

adminRouter.patch('/listings/:id', wrap(async (req, res) => {
  const r = await updateListing(req, String(req.params.id), req.body);
  res.json({ listing: listingView(r, req.user) });
}));

adminRouter.post('/listings/:id/status', wrap(async (req, res) => {
  const { status } = z.object({ status: z.enum(['active', 'returned', 'closed']) }).parse(req.body);
  await setListingStatus(req, String(req.params.id), status);
  res.json({ ok: true });
}));

adminRouter.post('/listings/:id/remove', wrap(async (req, res) => {
  const id = String(req.params.id);
  const b = z.object({ remove: z.boolean().default(true), reason: z.string().trim().min(3).max(300).optional() }).parse(req.body);
  if (b.remove && !b.reason) throw new HttpError(400, 'A reason is required', 'validation');
  if (!uuid.safeParse(id).success) throw new HttpError(404, 'Listing not found');
  const rows = await query(
    `UPDATE listings SET removed_at = CASE WHEN $2::boolean THEN now() ELSE NULL END, removed_reason = CASE WHEN $2::boolean THEN $3 ELSE NULL END
      WHERE id = $1 AND deleted_at IS NULL RETURNING owner_id, title`, [id, b.remove, b.reason ?? null]);
  if (!rows.length) throw new HttpError(404, 'Listing not found');
  await notify(rows[0].owner_id, 'moderation', b.remove ? 'Your listing was removed' : 'Your listing was restored',
    b.remove ? `"${rows[0].title}" was removed by a moderator: ${b.reason}` : `"${rows[0].title}" is visible again.`, { listingId: id });
  res.json({ ok: true });
}));

adminRouter.get('/reports', wrap(async (req, res) => {
  const q = z.object({ status: z.enum(['open', 'resolved', 'dismissed']).default('open') }).parse(req.query);
  const rows = await query(
    `SELECT r.*, ru.email AS reporter_email,
            CASE r.target_type WHEN 'listing' THEN (SELECT title FROM listings WHERE id = r.target_id)
                               ELSE (SELECT email FROM users WHERE id = r.target_id) END AS target_label
       FROM reports r JOIN users ru ON ru.id = r.reporter_id WHERE r.status = $1 ORDER BY r.created_at DESC LIMIT 100`, [q.status]);
  res.json({ items: rows.map((r) => ({ id: r.id, targetType: r.target_type, targetId: r.target_id, targetLabel: r.target_label,
    reason: r.reason, status: r.status, reporterEmail: r.reporter_email, adminNote: r.admin_note, createdAt: r.created_at })) });
}));

adminRouter.post('/reports/:id/resolve', wrap(async (req, res) => {
  const id = String(req.params.id);
  const b = z.object({ status: z.enum(['resolved', 'dismissed']), note: z.string().trim().max(500).optional() }).parse(req.body);
  if (!uuid.safeParse(id).success) throw new HttpError(404, 'Report not found');
  const rows = await query(`UPDATE reports SET status=$2, admin_note=$3, resolved_at=now() WHERE id=$1 RETURNING id`, [id, b.status, b.note ?? null]);
  if (!rows.length) throw new HttpError(404, 'Report not found');
  res.json({ ok: true });
}));

// Removes every demo listing and its photos. The is_demo condition is the only selector: real listings are never touched.
adminRouter.delete('/demo-listings', wrap(async (_req, res) => {
  res.json({ deleted: await deleteAllDemoListings() });
}));

void _internal;
