import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { ZodError } from 'zod';
import { config } from '../config';
import { query } from '../db';

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

export type AuthUser = { id: string; role: 'user' | 'admin'; displayName: string };
declare global { namespace Express { interface Request { user?: AuthUser } } }

export function signAccessToken(userId: string): string {
  return jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: config.accessTokenTtlSec });
}

async function loadUser(req: Request): Promise<AuthUser | null> {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return null;
  let sub: string;
  try {
    const payload = jwt.verify(h.slice(7), config.jwtSecret) as jwt.JwtPayload;
    sub = String(payload.sub);
  } catch { throw new HttpError(401, 'Invalid or expired token', 'token_invalid'); }
  // Always hit the DB so suspension and role changes take effect immediately.
  const rows = await query<{ id: string; role: 'user' | 'admin'; display_name: string; suspended_at: Date | null }>(
    'SELECT id, role, display_name, suspended_at FROM users WHERE id = $1', [sub]);
  const u = rows[0];
  if (!u) throw new HttpError(401, 'Account not found', 'token_invalid');
  if (u.suspended_at) throw new HttpError(403, 'This account has been suspended', 'suspended');
  return { id: u.id, role: u.role, displayName: u.display_name };
}

/** Attaches req.user when a valid token is present; anonymous browsing continues. */
export const optionalAuth = wrap(async (req, _res, next) => { req.user = (await loadUser(req)) ?? undefined; next(); });

export const requireAuth = wrap(async (req, _res, next) => {
  const u = await loadUser(req);
  if (!u) throw new HttpError(401, 'Please log in', 'auth_required');
  req.user = u; next();
});

export const requireAdmin = wrap(async (req, _res, next) => {
  const u = await loadUser(req);
  if (!u) throw new HttpError(401, 'Please log in', 'auth_required');
  if (u.role !== 'admin') throw new HttpError(403, 'Admin only', 'forbidden');
  req.user = u; next();
});

type H = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
export function wrap(fn: H) {
  return (req: Request, res: Response, next: NextFunction) => { fn(req, res, next).catch(next); };
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
  if (err instanceof ZodError) {
    return res.status(400).json({ error: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '), code: 'validation' });
  }
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Image is too large (max 4 MB)', code: 'image_too_large' });
  if (err?.name === 'MulterError') return res.status(400).json({ error: 'Invalid upload', code: 'validation' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON', code: 'validation' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong', code: 'internal' });
}
