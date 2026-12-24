import fs from 'fs';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { query } from '../src/db';
import { demoListings } from '../src/demoData';
import { seedDemoListings } from '../src/lib/demo';
import { setup } from '../src/setup';
import { api, newAdmin, newUser, png, pool, post, resetDb } from './helpers';

const uploads = path.resolve(process.env.UPLOAD_DIR ?? 'uploads');
const photoOf = (url: string) => path.join(uploads, url.split('/uploads/')[1]);
const list = async (q = '') => (await api().get('/api/v1/listings?pageSize=50' + q)).body;

beforeAll(async () => { await resetDb(); expect(await seedDemoListings()).toBe(20); });
afterAll(() => pool.end());

describe('location dataset', () => {
  it('contains all 7 provinces, 77 districts and 753 local levels, and seeding again adds nothing', async () => {
    const count = async () => Object.fromEntries((await query('SELECT kind, count(*)::int AS n FROM locations GROUP BY kind')).map((r) => [r.kind, r.n]));
    const before = await count();
    expect(before).toMatchObject({ province: 7, district: 77, municipality: 753 });
    const { seedLocations } = await import('../src/seedLocations');
    await seedLocations();
    expect(await count()).toEqual(before);
  });
  it('gives every local level coordinates inside Nepal and near its district', async () => {
    const rows = await query(`SELECT m.name, m.lat, m.lng, abs(m.lat - d.lat) AS dlat, abs(m.lng - d.lng) AS dlng
      FROM locations m JOIN locations d ON d.id = m.parent_id WHERE m.kind = 'municipality'`);
    for (const r of rows) {
      expect(r.lat, r.name).toBeGreaterThan(26.3); expect(r.lat, r.name).toBeLessThan(30.5);
      expect(r.lng, r.name).toBeGreaterThan(80); expect(r.lng, r.name).toBeLessThan(88.3);
      expect(Math.max(r.dlat, r.dlng), r.name).toBeLessThan(0.75);
    }
  });
});

describe('demo listings', () => {
  it('adds 10 found and 10 lost through the normal API, all labelled, with photo, place and no contact', async () => {
    for (const type of ['found', 'lost']) {
      const { items, total } = await list('&type=' + type);
      expect(total).toBe(10);
      for (const l of items) {
        expect(l).toMatchObject({ isDemo: true, posterName: 'Demo', contact: { canCall: false, canMessage: false, phone: null } });
        expect(l.description.length).toBeGreaterThan(5);
        expect(l.location.label).toBeTruthy();
        expect(fs.existsSync(photoOf(l.imageUrl))).toBe(true);
      }
    }
    expect(new Set(demoListings.map((d) => d.photo)).size).toBe(20);
  });
  it('never contains anything that looks like a phone number or e-mail', () => {
    for (const d of demoListings) expect(d.title + d.description).not.toMatch(/\d{6,}|@/);
  });
  it('is not added twice', async () => {
    expect(await seedDemoListings()).toBe(0);
    expect((await list()).total).toBe(20);
  });
  it('users cannot create a listing that is marked as demo', async () => {
    const u = await newUser();
    const r = await post(u, { title: 'Real one', isDemo: 'true', is_demo: 'true' });
    expect(r.status).toBe(201); expect(r.body.listing.isDemo).toBe(false);
    expect((await api().delete('/api/v1/listings/' + r.body.listing.id).set(u.auth)).status).toBe(204);
  });
  it('cannot be messaged, edited, or used to log in, and does not match real reports', async () => {
    const u = await newUser(); const admin = await newAdmin();
    const demo = (await list('&type=found&q=Black Wallet')).items[0];
    expect((await api().post(`/api/v1/listings/${demo.id}/conversations`).set(u.auth).send({ body: 'hello' })).status).toBe(400);
    expect((await api().patch(`/api/v1/admin/listings/${demo.id}`).set(admin.auth).send({ phone: '9800000000' })).status).toBe(400);
    expect((await api().post('/api/v1/auth/login').send({ email: 'demo@found-and-lost.invalid', password: '!' })).status).toBe(401);
    const mine = await post(u, { type: 'lost', title: 'Black Wallet', category: 'wallets' });
    await new Promise((r) => setTimeout(r, 200));
    expect(await query('SELECT 1 FROM match_suggestions')).toHaveLength(0);
    await api().delete('/api/v1/listings/' + mine.body.listing.id).set(u.auth);
  });
  it('does not count as real activity', async () => {
    const admin = await newAdmin();
    const { stats } = (await api().get('/api/v1/admin/stats').set(admin.auth)).body;
    expect(stats).toMatchObject({ found_total: 0, lost_total: 0, active_listings: 0, demo_found: 10, demo_lost: 10 });
    const users = (await api().get('/api/v1/admin/users?q=demo').set(admin.auth)).body.items;
    expect(users).toHaveLength(0);
  });
});

describe('removing demo listings', () => {
  it('only an admin can, one at a time or all at once, and real listings and photos stay untouched', async () => {
    const admin = await newAdmin(); const u = await newUser('Real');
    const real = (await post(u, { type: 'found', title: 'Black Wallet' }, await png())).body.listing;
    const before = await query('SELECT * FROM listings WHERE id = $1', [real.id]);
    const demos = (await api().get('/api/v1/admin/listings?demo=true').set(admin.auth)).body.items;
    expect(demos).toHaveLength(20);
    expect((await api().get('/api/v1/admin/listings?demo=false').set(admin.auth)).body.items.some((l: any) => l.isDemo)).toBe(false);

    // Ordinary users and visitors are refused.
    expect((await api().delete('/api/v1/admin/demo-listings')).status).toBe(401);
    expect((await api().delete('/api/v1/admin/demo-listings').set(u.auth)).status).toBe(403);
    expect((await api().delete('/api/v1/listings/' + demos[0].id).set(u.auth)).status).toBe(403);
    expect((await list()).total).toBe(21);

    // One.
    expect((await api().delete('/api/v1/listings/' + demos[0].id).set(admin.auth)).status).toBe(204);
    expect(fs.existsSync(photoOf(demos[0].imageUrl))).toBe(false);
    expect(fs.existsSync(photoOf(demos[1].imageUrl))).toBe(true);
    expect((await list()).total).toBe(20);

    // All.
    const r = await api().delete('/api/v1/admin/demo-listings').set(admin.auth);
    expect(r.body).toEqual({ deleted: 19 });
    for (const d of demos) { expect(fs.existsSync(photoOf(d.imageUrl))).toBe(false); expect(fs.existsSync(photoOf(d.thumbUrl))).toBe(false); }
    const left = await list();
    expect(left.items.map((l: any) => l.id)).toEqual([real.id]);
    expect(await query('SELECT * FROM listings WHERE id = $1', [real.id])).toEqual(before);
    expect(fs.existsSync(photoOf(real.imageUrl))).toBe(true);
    expect((await api().delete('/api/v1/admin/demo-listings').set(admin.auth)).body).toEqual({ deleted: 0 });
  });
  it('stay removed when the site is deployed again', async () => {
    await setup(() => {});
    expect((await list()).items.filter((l: any) => l.isDemo)).toHaveLength(0);
  });
});

describe('production setup', () => {
  const wipe = () => pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  it('prepares an empty database, adding the admin once', async () => {
    await wipe();
    process.env.ADMIN_EMAIL = 'Boss@Example.com'; process.env.ADMIN_PASSWORD = 'a-long-password-1';
    const log: string[] = [];
    await setup((m) => log.push(m));
    expect(log).toEqual(['Database ready', 'Demo listings added: 20', 'Admin account created']);
    const login = () => api().post('/api/v1/auth/login').send({ email: 'boss@example.com', password: 'a-long-password-1' });
    expect((await login()).body.user.role).toBe('admin');
    process.env.ADMIN_PASSWORD = 'another-password-2';
    await setup(() => {});
    expect((await login()).status).toBe(200); // a later deployment does not reset it
    delete process.env.ADMIN_EMAIL; delete process.env.ADMIN_PASSWORD;
  });
  it('still finishes when photo storage fails, and adds the demo listings next time', async () => {
    await wipe();
    const { storage } = await import('../src/lib/storage');
    const broken = vi.spyOn(storage, 'put').mockRejectedValue(new Error('private store'));
    const log: string[] = [];
    await setup((m) => log.push(m));
    expect(log).toContain('Demo listings NOT added: private store');
    expect(await query('SELECT 1 FROM listings UNION ALL SELECT 1 FROM users UNION ALL SELECT 1 FROM setup_steps')).toHaveLength(0);
    broken.mockRestore(); log.length = 0;
    await setup((m) => log.push(m));
    expect(log).toContain('Demo listings added: 20');
  });
  it('refuses a migration without a backup once there is data', async () => {
    await query(`DELETE FROM schema_migrations WHERE name LIKE '003%'`);
    await expect(setup(() => {})).rejects.toThrow(/needs a backup/);
  });
  it('never touches a database that belongs to another project', async () => {
    await wipe(); await pool.query('CREATE TABLE orders (id int)');
    await expect(setup(() => {})).rejects.toThrow(/another project/);
    expect(await query(`SELECT table_name FROM information_schema.tables WHERE table_schema='public'`)).toEqual([{ table_name: 'orders' }]);
  });
});
