import express from 'express';
import request from 'supertest';
import { rateLimit } from 'express-rate-limit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PgRateLimitStore } from '../src/lib/rateLimitStore';
import { api, newUser, pool, resetDb } from './helpers';

beforeAll(resetDb);
afterAll(() => pool.end());

describe('rate limiting (Postgres-backed, shared across serverless instances)', () => {
  it('blocks after the limit and counts persist across separate limiter instances', async () => {
    const make = () => {
      const a = express();
      a.use(rateLimit({ windowMs: 60_000, limit: 3, store: new PgRateLimitStore('t'), keyGenerator: () => 'k', validate: false }));
      a.get('/', (_q, r) => { r.json({ ok: true }); });
      return a;
    };
    const first = make(), second = make(); // two "instances"
    expect((await request(first).get('/')).status).toBe(200);
    expect((await request(second).get('/')).status).toBe(200);
    expect((await request(first).get('/')).status).toBe(200);
    expect((await request(second).get('/')).status).toBe(429);
    expect((await request(first).get('/')).status).toBe(429);
  });
  it('window resets after expiry', async () => {
    await pool.query("UPDATE rate_limits SET reset_at = now() - interval '1 second'");
    const a = express();
    a.use(rateLimit({ windowMs: 60_000, limit: 3, store: new PgRateLimitStore('t'), keyGenerator: () => 'k', validate: false }));
    a.get('/', (_q, r) => { r.json({ ok: true }); });
    expect((await request(a).get('/')).status).toBe(200);
  });
});

describe('change password', () => {
  it('requires the current password, revokes other sessions, and the new password works', async () => {
    const u = await newUser('Pw');
    expect((await api().post('/api/v1/auth/change-password').set(u.auth).send({ currentPassword: 'wrong-wrong', newPassword: 'newpassword1' })).status).toBe(400);
    expect((await api().post('/api/v1/auth/change-password').send({ currentPassword: 'password123', newPassword: 'newpassword1' })).status).toBe(401);
    const ok = await api().post('/api/v1/auth/change-password').set(u.auth).send({ currentPassword: 'password123', newPassword: 'newpassword1' });
    expect(ok.status).toBe(200);
    expect((await api().post('/api/v1/auth/refresh').send({ refreshToken: u.refresh })).status).toBe(401);
    expect((await api().post('/api/v1/auth/login').send({ email: u.email, password: 'password123' })).status).toBe(401);
    expect((await api().post('/api/v1/auth/login').send({ email: u.email, password: 'newpassword1' })).status).toBe(200);
  });
});
