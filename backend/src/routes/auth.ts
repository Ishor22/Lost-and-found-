import crypto from 'crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { config } from '../config';
import { query, tx } from '../db';
import { deleteImages } from '../lib/images';
import { PgRateLimitStore } from '../lib/rateLimitStore';
import { HttpError, requireAuth, signAccessToken, wrap } from '../lib/http';

export const authRouter = Router();
const BCRYPT_COST = Number(process.env.BCRYPT_COST ?? 12);
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: Number(process.env.AUTH_RATE_LIMIT ?? 30), standardHeaders: true, legacyHeaders: false, store: new PgRateLimitStore('auth'),
  message: { error: 'Too many attempts. Please try again later.', code: 'rate_limited' } });

export const phoneSchema = z.string().trim().regex(/^\+?[0-9][0-9\s-]{6,16}$/, 'Enter a valid phone number');

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  displayName: z.string().trim().min(2).max(60),
  phone: phoneSchema.optional(),
});
const loginSchema = z.object({ email: z.string().trim().toLowerCase(), password: z.string().max(128) });

async function issueTokens(userId: string) {
  const refresh = crypto.randomBytes(32).toString('hex');
  await query('INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1,$2, now() + ($3 || \' days\')::interval)',
    [userId, sha(refresh), String(config.refreshTokenTtlDays)]);
  return { accessToken: signAccessToken(userId), refreshToken: refresh, expiresInSec: config.accessTokenTtlSec };
}

const userView = (u: any) => ({ id: u.id, email: u.email, displayName: u.display_name, phone: u.phone, role: u.role, createdAt: u.created_at });

authRouter.post('/register', authLimiter, wrap(async (req, res) => {
  const b = registerSchema.parse(req.body);
  const hash = await bcrypt.hash(b.password, BCRYPT_COST);
  try {
    const [u] = await query(
      'INSERT INTO users (email, password_hash, display_name, phone) VALUES ($1,$2,$3,$4) RETURNING *',
      [b.email, hash, b.displayName, b.phone ?? null]);
    res.status(201).json({ user: userView(u), ...(await issueTokens(u.id)) });
  } catch (e: any) {
    if (e.code === '23505') throw new HttpError(409, 'An account with this email already exists', 'email_taken');
    throw e;
  }
}));

authRouter.post('/login', authLimiter, wrap(async (req, res) => {
  const b = loginSchema.parse(req.body);
  const [u] = await query('SELECT * FROM users WHERE lower(email) = $1', [b.email]);
  // Compare even when the user is missing to keep timing similar.
  const ok = await bcrypt.compare(b.password, u?.password_hash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi');
  if (!u || !ok) throw new HttpError(401, 'Incorrect email or password', 'bad_credentials');
  if (u.suspended_at) throw new HttpError(403, 'This account has been suspended', 'suspended');
  res.json({ user: userView(u), ...(await issueTokens(u.id)) });
}));

authRouter.post('/refresh', authLimiter, wrap(async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string().min(10) }).parse(req.body);
  // Rotate: revoke the presented token atomically; reuse of an old token fails.
  const [t] = await query(
    `UPDATE refresh_tokens SET revoked_at = now()
      WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now() RETURNING user_id`, [sha(refreshToken)]);
  if (!t) throw new HttpError(401, 'Session expired. Please log in again.', 'refresh_invalid');
  const [u] = await query('SELECT * FROM users WHERE id = $1', [t.user_id]);
  if (!u || u.suspended_at) throw new HttpError(403, 'This account has been suspended', 'suspended');
  res.json({ user: userView(u), ...(await issueTokens(u.id)) });
}));

authRouter.post('/logout', wrap(async (req, res) => {
  const { refreshToken } = z.object({ refreshToken: z.string().optional() }).parse(req.body ?? {});
  if (refreshToken) await query('UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1', [sha(refreshToken)]);
  res.status(204).end();
}));

authRouter.get('/me', requireAuth, wrap(async (req, res) => {
  const [u] = await query('SELECT * FROM users WHERE id = $1', [req.user!.id]);
  res.json({ user: userView(u) });
}));

authRouter.patch('/me', requireAuth, wrap(async (req, res) => {
  const b = z.object({ displayName: z.string().trim().min(2).max(60).optional(), phone: phoneSchema.nullable().optional() }).parse(req.body);
  const [u] = await query(
    `UPDATE users SET display_name = COALESCE($2, display_name), phone = CASE WHEN $3::boolean THEN $4 ELSE phone END WHERE id = $1 RETURNING *`,
    [req.user!.id, b.displayName ?? null, b.phone !== undefined, b.phone ?? null]);
  res.json({ user: userView(u) });
}));

authRouter.post('/change-password', requireAuth, authLimiter, wrap(async (req, res) => {
  const b = z.object({ currentPassword: z.string().max(128), newPassword: z.string().min(8).max(128) }).parse(req.body);
  const [u] = await query('SELECT password_hash FROM users WHERE id = $1', [req.user!.id]);
  if (!(await bcrypt.compare(b.currentPassword, u.password_hash))) throw new HttpError(400, 'Current password is incorrect', 'bad_credentials');
  await query('UPDATE users SET password_hash = $2 WHERE id = $1', [req.user!.id, await bcrypt.hash(b.newPassword, BCRYPT_COST)]);
  await query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [req.user!.id]); // sign out other sessions
  res.json({ ...(await issueTokens(req.user!.id)) });
}));

/**
 * Permanently deletes an account and everything that belongs to it. Asks for the email and password again,
 * so the app and the public page /delete-account use the same request (also for suspended accounts).
 * What goes is described on /privacy-policy: keep the two the same.
 */
authRouter.post('/delete-account', authLimiter, wrap(async (req, res) => {
  const b = loginSchema.parse(req.body);
  const [u] = await query('SELECT id, password_hash, role FROM users WHERE lower(email) = $1', [b.email]);
  const ok = await bcrypt.compare(b.password, u?.password_hash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi');
  // 400, not 401: a mistyped password must not look like an ended login to the app.
  if (!u || !ok) throw new HttpError(400, 'Incorrect email or password', 'bad_credentials');
  if (u.role === 'admin') throw new HttpError(403, 'Administrator accounts cannot be deleted here', 'admin_account');

  const images = await tx(async (c) => {
    await c.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [u.id]); // nothing new can be added meanwhile
    const mine = (await c.query('SELECT id, image_key, thumb_key FROM listings WHERE owner_id = $1', [u.id])).rows;
    const listingIds = mine.map((l) => l.id);
    await c.query('DELETE FROM reports WHERE reporter_id = $1 OR target_id = $1 OR target_id = ANY($2::uuid[])', [u.id, listingIds]);
    // Messages and notifications of these conversations go with them.
    await c.query('DELETE FROM conversations WHERE owner_id = $1 OR initiator_id = $1 OR listing_id = ANY($2::uuid[])', [u.id, listingIds]);
    await c.query('DELETE FROM listings WHERE owner_id = $1', [u.id]);
    await c.query('DELETE FROM users WHERE id = $1', [u.id]); // sessions, blocks and notifications cascade
    return mine.flatMap((l) => [l.image_key, l.thumb_key]);
  });
  await deleteImages(images);
  res.status(204).end();
}));
