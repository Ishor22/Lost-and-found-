import { randomUUID } from 'crypto';
import { Router, Request, Response } from 'express';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config';
import { query } from '../db';
import { HttpError, optionalAuth, requireAuth, wrap } from '../lib/http';
import { deleteImages, processAndStoreImage } from '../lib/images';
import { resolveDistrict, resolveLocation } from '../lib/locations';
import { CATEGORIES, LISTING_JOINS, LISTING_SELECT, listingView, withoutPhone } from '../lib/listingView';
import { PgRateLimitStore } from '../lib/rateLimitStore';
import { isSampleKey, matchSample, sampleKey } from '../lib/samples';
import { findAndNotifyMatches } from '../lib/matching';
import { notify } from '../lib/notify';
import { phoneSchema } from './auth';

export const listingsRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxImageBytes, files: 1, fields: 20 } });

const postLimiter = rateLimit({
  windowMs: 60 * 60_000, limit: Number(process.env.POST_RATE_LIMIT ?? 10), standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? 'anon', store: new PgRateLimitStore('post'),
  message: { error: 'You are posting too quickly. Please try again later.', code: 'rate_limited' },
  validate: { keyGeneratorIpFallback: false },
});

// Multipart values arrive as strings; empty string means "not provided".
const emptyToUndef = (v: unknown) => (v === '' || v === null ? undefined : v);
const opt = <T extends z.ZodTypeAny>(s: T) => z.preprocess(emptyToUndef, s.optional());
const bool = z.preprocess((v) => (v === 'true' || v === true ? true : v === 'false' || v === false ? false : v), z.boolean());

const fields = {
  title: z.string().trim().min(2, 'Item name is required').max(120),
  category: z.enum(CATEGORIES),
  description: z.string().trim().max(2000),
  eventDate: opt(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')),
  locationId: opt(z.coerce.number().int().positive()),
  districtId: opt(z.coerce.number().int().positive()),  // with customPlace: the two location fields of the form
  customPlace: opt(z.string().trim().max(120)),
  phone: opt(phoneSchema),
  contactPreference: z.enum(['phone', 'message', 'both']),
  showPhone: bool,
};
const createSchema = z.object({
  type: z.enum(['lost', 'found']),
  ...fields,
  category: fields.category.default('other'),
  description: fields.description.default(''),
  contactPreference: fields.contactPreference.default('message'),
  showPhone: bool.default(true),
  useSample: bool.default(false),          // without a photo: use the sample picture that belongs to the name
  submissionId: opt(z.string().uuid()),    // chosen by the form, so sending it again never creates a second listing
});
const updateSchema = z.object({
  title: fields.title.optional(), category: fields.category.optional(), description: fields.description.optional(),
  eventDate: z.preprocess((v) => (v === '' ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()),
  locationId: z.preprocess((v) => (v === '' ? null : v), z.coerce.number().int().positive().nullable().optional()),
  districtId: fields.districtId,
  customPlace: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(120).nullable().optional()),
  phone: z.preprocess((v) => (v === '' ? null : v), phoneSchema.nullable().optional()),
  contactPreference: fields.contactPreference.optional(),
  showPhone: bool.optional(),
  removeImage: bool.optional(),
  useSample: bool.optional(),
});

function validateContact(pref: string, phone: string | null | undefined, showPhone: boolean) {
  if (pref !== 'message' && !phone) throw new HttpError(400, 'A phone number is required for phone contact', 'validation');
  if (pref === 'phone' && !showPhone) throw new HttpError(400, 'Phone-only contact needs the number to be shown', 'validation');
  if (showPhone && !phone && pref !== 'message') throw new HttpError(400, 'A phone number is required to show it', 'validation');
}

async function locationColumns(locationId: number | null | undefined, districtId?: number, specific?: string | null) {
  if (districtId) {
    if (!specific) throw new HttpError(400, 'Please enter the specific location', 'validation');
    const at = await resolveDistrict(districtId, specific);
    if (!at) throw new HttpError(400, 'Unknown district', 'validation');
    return { location_id: at.id, province_id: at.provinceId, district_id: at.districtId, municipality_id: at.municipalityId };
  }
  if (!locationId) return { location_id: null, province_id: null, district_id: null, municipality_id: null };
  const loc = await resolveLocation(locationId);
  if (!loc) throw new HttpError(400, 'Unknown location', 'validation');
  return { location_id: loc.id, province_id: loc.provinceId, district_id: loc.districtId, municipality_id: loc.municipalityId };
}

const escLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');

// ---- Browse / search ------------------------------------------------------
const listSchema = z.object({
  type: z.enum(['lost', 'found']).optional(),
  q: z.string().trim().max(80).optional(),
  category: z.enum(CATEGORIES).optional(),
  provinceId: z.coerce.number().int().optional(),
  districtId: z.coerce.number().int().optional(),
  municipalityId: z.coerce.number().int().optional(),
  place: z.string().trim().max(120).optional(),         // words of the specific location
  from: z.coerce.number().int().optional(),            // selected browsing location id (no GPS)
  mine: bool.optional(),
  status: z.enum(['active', 'returned', 'closed', 'all']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

listingsRouter.get('/', optionalAuth, wrap(async (req, res) => {
  const q = listSchema.parse(req.query);
  if (q.mine && !req.user) throw new HttpError(401, 'Please log in', 'auth_required');
  const from = q.from ? await resolveLocation(q.from) : null;
  if (q.from && !from) throw new HttpError(400, 'Unknown browsing location', 'validation');

  const p: unknown[] = [];
  const add = (v: unknown) => { p.push(v); return `$${p.length}`; };
  const where: string[] = ['li.deleted_at IS NULL'];
  if (q.mine) {
    where.push(`li.owner_id = ${add(req.user!.id)}`);       // owners also see their own removed listings
  } else {
    where.push('li.removed_at IS NULL');
  }
  const status = q.status ?? (q.mine ? 'all' : 'active');   // returned/closed hidden by default
  if (status !== 'all') where.push(`li.status = ${add(status)}`);
  if (q.type) where.push(`li.type = ${add(q.type)}`);
  if (q.category) where.push(`li.category = ${add(q.category)}`);
  if (q.provinceId) where.push(`li.province_id = ${add(q.provinceId)}`);
  if (q.districtId) where.push(`li.district_id = ${add(q.districtId)}`);
  if (q.municipalityId) where.push(`li.municipality_id = ${add(q.municipalityId)}`);
  if (q.place) {
    // Every word must occur, whatever the capitals, spaces and punctuation; or the whole text when spaces are ignored ("newbaneshwor").
    const plain = (s: string) => s.toLowerCase().replace(/[\s,.;:()/-]+/g, ' ').trim();
    const text = `regexp_replace(lower(concat_ws(' ', li.custom_place, l.name, m.name, d.name)), '[[:space:],.;:()/-]+', ' ', 'g')`;
    const all = plain(q.place).split(' ').filter(Boolean).map((w) => `${text} LIKE ${add(`%${escLike(w)}%`)}`);
    if (all.length) where.push(`((${all.join(' AND ')}) OR replace(${text}, ' ', '') LIKE ${add(`%${escLike(plain(q.place).replace(/ /g, ''))}%`)})`);
  }
  if (q.q) {
    const like = add(`%${escLike(q.q)}%`);
    where.push(`(li.title ILIKE ${like} OR li.custom_place ILIKE ${like} OR li.category::text ILIKE ${like}
      OR replace(li.category,'_',' ') ILIKE ${like} OR l.name ILIKE ${like} OR d.name ILIKE ${like} OR m.name ILIKE ${like})`);
  }

  // Distance (haversine, km) between the selected browsing location and the listing's location.
  let distExpr = 'NULL::double precision';
  let rankExpr = '6';
  if (from) {
    const fid = add(from.id), flat = add(from.lat), flng = add(from.lng);
    const fmuni = add(from.municipalityId), fdist = add(from.districtId), nearby = add(config.nearbyKm);
    const fprecise = add(from.kind === 'place' || from.kind === 'municipality');
    distExpr = `CASE WHEN ${flat}::double precision IS NULL OR ${flng}::double precision IS NULL OR l.lat IS NULL OR l.lng IS NULL THEN NULL
      ELSE 2 * 6371.0088 * asin(least(1, sqrt(
        power(sin(radians(l.lat - ${flat}::double precision) / 2), 2) +
        cos(radians(${flat}::double precision)) * cos(radians(l.lat)) * power(sin(radians(l.lng - ${flng}::double precision) / 2), 2)))) END`;
    rankExpr = `CASE
      WHEN li.location_id IS NULL THEN 6
      WHEN li.location_id = ${fid}::int THEN 1
      WHEN ${fprecise}::boolean AND l.kind IN ('place','municipality') AND dist.km IS NOT NULL AND dist.km <= ${nearby}::double precision THEN 2
      WHEN ${fmuni}::int IS NOT NULL AND li.municipality_id = ${fmuni}::int THEN 3
      WHEN ${fdist}::int IS NOT NULL AND li.district_id = ${fdist}::int THEN 4
      ELSE 5 END`;
  }
  const whereSql = where.join(' AND ');
  const order = from
    ? 'rank ASC, distance_km ASC NULLS LAST, li.created_at DESC'
    : 'li.created_at DESC';
  const base = `FROM listings li ${LISTING_JOINS} CROSS JOIN LATERAL (SELECT ${distExpr} AS km) dist WHERE ${whereSql}`;
  const limit = add(q.pageSize), offset = add((q.page - 1) * q.pageSize);
  const rows = await query(
    `SELECT ${LISTING_SELECT}, dist.km AS distance_km, ${rankExpr} AS rank, count(*) OVER() AS total_count
       ${base} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`, p);
  const total = rows.length ? Number(rows[0].total_count) : 0;
  res.json({
    items: rows.map((r) => ({ ...withoutPhone(listingView(r, req.user)), locationRank: from ? r.rank : null })),
    page: q.page, pageSize: q.pageSize, total, sortedBy: from ? 'nearest' : 'newest',
  });
}));

// ---- Single listing -------------------------------------------------------
async function fetchListing(id: string, req: Request, fromId?: number) {
  if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, 'Listing not found');
  const from = fromId ? await resolveLocation(fromId) : null;
  const rows = await query(
    `SELECT ${LISTING_SELECT},
       CASE WHEN $2::double precision IS NULL OR $3::double precision IS NULL OR l.lat IS NULL OR l.lng IS NULL THEN NULL
         ELSE 2 * 6371.0088 * asin(least(1, sqrt(power(sin(radians(l.lat - $2::double precision) / 2), 2) +
              cos(radians($2::double precision)) * cos(radians(l.lat)) * power(sin(radians(l.lng - $3::double precision) / 2), 2)))) END AS distance_km
       FROM listings li ${LISTING_JOINS} WHERE li.id = $1 AND li.deleted_at IS NULL`, [id, from?.lat ?? null, from?.lng ?? null]);
  const r = rows[0];
  const privileged = req.user && (req.user.role === 'admin' || req.user.id === r?.owner_id);
  if (!r || (r.removed_at && !privileged)) throw new HttpError(404, 'Listing not found');
  return r;
}

listingsRouter.get('/:id', optionalAuth, wrap(async (req, res) => {
  const from = z.coerce.number().int().optional().parse(req.query.from);
  res.json({ listing: listingView(await fetchListing(String(req.params.id), req, from), req.user) });
}));

/** Answers a form that was already accepted with the listing it created. */
async function alreadySent(id: string, req: Request, res: Response) {
  const [l] = await query('SELECT owner_id, deleted_at FROM listings WHERE id = $1', [id]);
  if (!l) return false;
  if (l.owner_id !== req.user!.id || l.deleted_at) throw new HttpError(409, 'You already posted this item a moment ago', 'duplicate');
  res.json({ listing: listingView(await fetchListing(id, req), req.user) });
  return true;
}

// ---- Create ---------------------------------------------------------------
listingsRouter.post('/', requireAuth, postLimiter, upload.single('image'), wrap(async (req, res) => {
  const b = createSchema.parse(req.body);
  validateContact(b.contactPreference, b.phone, b.showPhone);
  const loc = await locationColumns(b.locationId, b.districtId, b.customPlace);

  if (b.submissionId && (await alreadySent(b.submissionId, req, res))) return;

  // Duplicate-submission guard: same user, type and title within 10 minutes.
  const dup = await query(
    `SELECT 1 FROM listings WHERE owner_id=$1 AND type=$2 AND lower(title)=lower($3) AND created_at > now() - interval '10 minutes' AND deleted_at IS NULL`,
    [req.user!.id, b.type, b.title]);
  if (dup.length) throw new HttpError(409, 'You already posted this item a moment ago', 'duplicate');

  const stored = req.file ? await processAndStoreImage(req.file.buffer) : null;
  const sample = !stored && b.useSample ? matchSample(b.title, b.category) : null;
  const img = stored ?? (sample ? { imageKey: sampleKey(sample.key), thumbKey: null } : null);
  const [row] = await query(
    `INSERT INTO listings (id, owner_id, type, title, category, description, event_date, location_id, province_id, district_id, municipality_id,
       custom_place, image_key, thumb_key, phone, contact_pref, show_phone)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) ON CONFLICT (id) DO NOTHING RETURNING id`,
    [b.submissionId ?? randomUUID(), req.user!.id, b.type, b.title, b.category, b.description, b.eventDate ?? null, loc.location_id, loc.province_id, loc.district_id,
      loc.municipality_id, b.customPlace ?? null, img?.imageKey ?? null, img?.thumbKey ?? null, b.phone ?? null, b.contactPreference,
      b.contactPreference === 'message' ? false : b.showPhone]);
  if (!row) { // the same form arrived twice at the same moment: the other request created the listing
    await deleteImages([stored?.imageKey, stored?.thumbKey]);
    if (await alreadySent(b.submissionId!, req, res)) return;
    throw new HttpError(409, 'You already posted this item a moment ago', 'duplicate');
  }
  findAndNotifyMatches(row.id).catch((e) => console.error('match error', e));
  res.status(201).json({ listing: listingView(await fetchListing(row.id, req), req.user) });
}));

// ---- Update (owner or admin) ---------------------------------------------
export async function updateListing(req: Request, id: string, rawBody: unknown, file?: Express.Multer.File) {
  const user = req.user!;
  const existing = await fetchListing(id, req);
  const isAdmin = user.role === 'admin';
  if (existing.owner_id !== user.id && !isAdmin) throw new HttpError(403, 'You can only edit your own listings', 'forbidden');

  if (existing.is_demo) throw new HttpError(400, 'Demo listings cannot be edited. Delete them instead.', 'demo');

  const b = updateSchema.parse(rawBody);
  const pref = b.contactPreference ?? existing.contact_pref;
  const phone = b.phone !== undefined ? b.phone : existing.phone;
  const showPhone = pref === 'message' ? false : (b.showPhone ?? existing.show_phone);
  validateContact(pref, phone, showPhone);
  const loc = b.locationId !== undefined || b.districtId ? await locationColumns(b.locationId, b.districtId, b.customPlace) : null;

  let img: { imageKey: string; thumbKey: string | null } | null = null;
  const hadSample = isSampleKey(existing.image_key);
  let noSample = false;
  if (file) img = await processAndStoreImage(file.buffer);
  else if (b.useSample ?? (hadSample && !b.removeImage)) { // a sample always follows the name of the item
    const sample = matchSample(b.title ?? existing.title, b.category ?? existing.category);
    if (sample) img = { imageKey: sampleKey(sample.key), thumbKey: null };
    else noSample = hadSample;
  }
  const clearImage = !img && (b.removeImage === true || noSample);

  // Ownership is re-checked inside the statement itself (defence against races).
  const rows = await query(
    `UPDATE listings SET
       title = COALESCE($3, title), category = COALESCE($4, category), description = COALESCE($5, description),
       event_date = CASE WHEN $6::boolean THEN $7::date ELSE event_date END,
       location_id = CASE WHEN $8::boolean THEN $9::int ELSE location_id END,
       province_id = CASE WHEN $8::boolean THEN $10::int ELSE province_id END,
       district_id = CASE WHEN $8::boolean THEN $11::int ELSE district_id END,
       municipality_id = CASE WHEN $8::boolean THEN $12::int ELSE municipality_id END,
       custom_place = CASE WHEN $13::boolean THEN $14 ELSE custom_place END,
       phone = $15, contact_pref = $16, show_phone = $17,
       image_key = CASE WHEN $18::boolean THEN $19 WHEN $20::boolean THEN NULL ELSE image_key END,
       thumb_key = CASE WHEN $18::boolean THEN $21 WHEN $20::boolean THEN NULL ELSE thumb_key END,
       updated_at = now()
     WHERE id = $1 AND deleted_at IS NULL AND ($2::boolean OR owner_id = $22) RETURNING id`,
    [id, isAdmin, b.title ?? null, b.category ?? null, b.description ?? null,
      b.eventDate !== undefined, b.eventDate ?? null,
      loc !== null, loc?.location_id ?? null, loc?.province_id ?? null, loc?.district_id ?? null, loc?.municipality_id ?? null,
      b.customPlace !== undefined, b.customPlace ?? null,
      phone ?? null, pref, showPhone,
      !!img, img?.imageKey ?? null, clearImage, img?.thumbKey ?? null, user.id]);
  if (!rows.length) throw new HttpError(403, 'You can only edit your own listings', 'forbidden');
  if (img || clearImage) await deleteImages([existing.image_key, existing.thumb_key]);
  if (isAdmin && existing.owner_id !== user.id) {
    await notify(existing.owner_id, 'moderation', 'Your listing was edited by a moderator', `"${existing.title}" was updated by the Found & Lost team.`, { listingId: id });
  }
  return fetchListing(id, req);
}

listingsRouter.patch('/:id', requireAuth, upload.single('image'), wrap(async (req, res) => {
  res.json({ listing: listingView(await updateListing(req, String(req.params.id), req.body, req.file), req.user) });
}));

// ---- Status (active / returned / closed) ----------------------------------
export async function setListingStatus(req: Request, id: string, status: 'active' | 'returned' | 'closed') {
  const user = req.user!;
  const isAdmin = user.role === 'admin';
  const rows = await query(
    `UPDATE listings SET status = $3, status_changed_at = now(), updated_at = now()
      WHERE id = $1 AND deleted_at IS NULL AND ($2::boolean OR owner_id = $4) RETURNING id, owner_id, title`,
    [id, isAdmin, status, user.id]);
  if (!rows.length) {
    const exists = await query('SELECT 1 FROM listings WHERE id=$1 AND deleted_at IS NULL', [id]).catch(() => []);
    throw exists.length ? new HttpError(403, 'You can only change your own listings', 'forbidden') : new HttpError(404, 'Listing not found');
  }
  const l = rows[0];
  if (l.owner_id !== user.id) {
    await notify(l.owner_id, 'listing', `Listing marked ${status}`, `A moderator set "${l.title}" to ${status}.`, { listingId: id });
  }
  if (status !== 'active') {
    // Let people who messaged about it know the item is no longer open.
    const people = await query('SELECT initiator_id FROM conversations WHERE listing_id = $1', [id]);
    for (const c of people) await notify(c.initiator_id, 'listing', `Listing ${status}`, `"${l.title}" is now ${status}.`, { listingId: id });
  }
}

listingsRouter.post('/:id/status', requireAuth, wrap(async (req, res) => {
  const { status } = z.object({ status: z.enum(['active', 'returned', 'closed']) }).parse(req.body);
  await setListingStatus(req, String(req.params.id), status);
  res.json({ listing: listingView(await fetchListing(String(req.params.id), req), req.user) });
}));

// ---- Delete (owner or admin; soft delete keeps history for reports) ------------------
listingsRouter.delete('/:id', requireAuth, wrap(async (req, res) => {
  const id = String(req.params.id);
  if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, 'Listing not found');
  const isAdmin = req.user!.role === 'admin';
  const rows = await query(
    `UPDATE listings SET deleted_at = now(), image_key = NULL, thumb_key = NULL WHERE id = $1 AND deleted_at IS NULL AND ($2::boolean OR owner_id = $3)
     RETURNING id, (SELECT image_key FROM listings WHERE id = $1) AS old_image, (SELECT thumb_key FROM listings WHERE id = $1) AS old_thumb`,
    [id, isAdmin, req.user!.id]);
  if (!rows.length) {
    const exists = await query('SELECT 1 FROM listings WHERE id=$1 AND deleted_at IS NULL', [id]);
    throw exists.length ? new HttpError(403, 'You can only delete your own listings', 'forbidden') : new HttpError(404, 'Listing not found');
  }
  // Only reached after the ownership-checked UPDATE succeeded.
  await deleteImages([rows[0].old_image, rows[0].old_thumb]);
  res.status(204).end();
}));

// ---- Report a listing -----------------------------------------------------
listingsRouter.post('/:id/report', requireAuth, rateLimit({ windowMs: 60 * 60_000, limit: 20, store: new PgRateLimitStore('report'), keyGenerator: (r) => r.user?.id ?? 'anon', validate: { keyGeneratorIpFallback: false } }),
  wrap(async (req, res) => {
    const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
    const l = await fetchListing(String(req.params.id), req);
    await query(`INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES ($1,'listing',$2,$3)`, [req.user!.id, l.id, reason]);
    res.status(201).json({ ok: true });
  }));

// ---- Possible matches (owner only; suggestions, not proof) ---------------------
listingsRouter.get('/:id/matches', requireAuth, wrap(async (req, res) => {
  const l = await fetchListing(String(req.params.id), req);
  if (l.owner_id !== req.user!.id && req.user!.role !== 'admin') throw new HttpError(403, 'Only the owner can see matches', 'forbidden');
  const col = l.type === 'lost' ? 'lost_listing_id' : 'found_listing_id';
  const other = l.type === 'lost' ? 'found_listing_id' : 'lost_listing_id';
  const rows = await query(
    `SELECT ${LISTING_SELECT}, ms.score FROM match_suggestions ms JOIN listings li ON li.id = ms.${other} ${LISTING_JOINS}
      WHERE ms.${col} = $1 AND li.deleted_at IS NULL AND li.removed_at IS NULL AND li.status = 'active' ORDER BY ms.score DESC LIMIT 10`, [l.id]);
  res.json({ disclaimer: 'These are suggestions only. Always verify ownership before returning an item.',
    items: rows.map((r) => ({ ...withoutPhone(listingView(r, req.user)), matchScore: Math.round(r.score * 100) / 100 })) });
}));

export const _internal = { fetchListing };
