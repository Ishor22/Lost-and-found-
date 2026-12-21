import type { ClientRateLimitInfo, Options, Store } from 'express-rate-limit';
import { query } from '../db';

/** express-rate-limit store backed by Postgres so limits hold across serverless instances. */
export class PgRateLimitStore implements Store {
  private windowMs = 60_000;
  prefix: string;
  constructor(prefix: string) { this.prefix = prefix; }
  init(options: Options) { this.windowMs = options.windowMs; }
  private k(key: string) { return `limit:${this.prefix}:${key}`; }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const [r] = await query<{ hits: number; reset_at: Date }>(
      `INSERT INTO rate_limits (key, hits, reset_at) VALUES ($1, 1, now() + ($2 || ' milliseconds')::interval)
       ON CONFLICT (key) DO UPDATE SET
         hits = CASE WHEN rate_limits.reset_at <= now() THEN 1 ELSE rate_limits.hits + 1 END,
         reset_at = CASE WHEN rate_limits.reset_at <= now() THEN now() + ($2 || ' milliseconds')::interval ELSE rate_limits.reset_at END
       RETURNING hits, reset_at`, [this.k(key), String(this.windowMs)]);
    if (Math.random() < 0.01) query(`DELETE FROM rate_limits WHERE reset_at < now() - interval '1 hour'`).catch(() => undefined);
    return { totalHits: r.hits, resetTime: r.reset_at };
  }
  async decrement(key: string) { await query('UPDATE rate_limits SET hits = GREATEST(hits - 1, 0) WHERE key = $1', [this.k(key)]); }
  async resetKey(key: string) { await query('DELETE FROM rate_limits WHERE key = $1', [this.k(key)]); }
}
