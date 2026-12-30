import fs from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, newAdmin, newUser, png, pool, post, resetDb } from './helpers';
import { query } from '../src/db';

beforeAll(resetDb);
afterAll(() => pool.end());

const remove = (email: string, password = 'password123') => api().post('/api/v1/auth/delete-account').send({ email, password });
const count = async (table: string, where: string, v: unknown) => (await query(`SELECT count(*)::int AS n FROM ${table} WHERE ${where}`, [v]))[0].n;

describe('account deletion', () => {
  it('needs the right password and never removes an administrator', async () => {
    const u = await newUser(), a = await newAdmin();
    expect((await remove(u.email, 'wrong-password')).status).toBe(400);
    expect((await remove('nobody@example.com')).status).toBe(400);
    expect((await remove(a.email)).body.code).toBe('admin_account');
    expect(await count('users', 'id = $1', u.id)).toBe(1);
  });

  it('removes the account with its listings, photos, chats and reports, and nothing of other people', async () => {
    const leaver = await newUser('Leaver'), other = await newUser('Other');
    const mine = (await post(leaver, { type: 'found', title: 'Goes away' }, await png())).body.listing;
    const gone = (await post(leaver, { title: 'Deleted earlier', phone: '9800000000' })).body.listing;
    await api().delete('/api/v1/listings/' + gone.id).set(leaver.auth);
    const theirs = (await post(other, { title: 'Stays' }, await png())).body.listing;
    const chat = async (who: typeof leaver, listing: string) => (await api().post(`/api/v1/listings/${listing}/conversations`).set(who.auth).send({ body: 'hello' })).body.conversationId;
    const c1 = await chat(other, mine.id), c2 = await chat(leaver, theirs.id);
    await api().post(`/api/v1/conversations/${c2}/block`).set(leaver.auth);
    await api().post(`/api/v1/listings/${mine.id}/report`).set(other.auth).send({ reason: 'about the leaver' });
    await api().post(`/api/v1/listings/${theirs.id}/report`).set(leaver.auth).send({ reason: 'by the leaver' });
    const file = (url: string) => path.join(process.env.UPLOAD_DIR!, url.split('/uploads/')[1]);
    expect(fs.existsSync(file(mine.imageUrl))).toBe(true);

    await api().post('/api/v1/auth/logout').send({});
    expect((await remove(leaver.email.toUpperCase())).status).toBe(204);

    for (const [t, w] of [['users', 'id = $1'], ['listings', 'owner_id = $1'], ['refresh_tokens', 'user_id = $1'], ['messages', 'sender_id = $1'], ['blocks', 'blocker_id = $1'], ['notifications', 'user_id = $1'], ['reports', 'reporter_id = $1']] as const) {
      expect(await count(t, w, leaver.id), t).toBe(0);
    }
    expect(await count('conversations', 'id = ANY($1)', [c1, c2])).toBe(0);
    expect(await count('reports', 'target_id = $1', mine.id)).toBe(0);
    expect(fs.existsSync(file(mine.imageUrl))).toBe(false);
    expect(fs.existsSync(file(theirs.imageUrl))).toBe(true);
    expect((await api().get('/api/v1/listings/' + theirs.id)).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(leaver.auth)).status).toBe(401);
    expect((await api().post('/api/v1/auth/refresh').send({ refreshToken: leaver.refresh })).status).toBe(401);
    expect((await api().post('/api/v1/auth/register').send({ email: leaver.email, password: 'password123', displayName: 'Again' })).status).toBe(201);
  });

  it('also works for a suspended account', async () => {
    const u = await newUser();
    await query('UPDATE users SET suspended_at = now() WHERE id = $1', [u.id]);
    expect((await remove(u.email)).status).toBe(204);
  });
});
