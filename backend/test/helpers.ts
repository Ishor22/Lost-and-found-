import path from 'path';
import fs from 'fs';
import request from 'supertest';
import sharp from 'sharp';
import bcrypt from 'bcryptjs';
import { pool, query } from '../src/db';
import { migrate } from '../src/migrate';
import { seedLocations } from '../src/seedLocations';
import { createApp } from '../src/app';

export const app = createApp();
export const api = () => request(app);

export async function resetDb() {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate();
  await seedLocations();
  fs.rmSync(path.resolve(process.env.UPLOAD_DIR!), { recursive: true, force: true });
}

let n = 0;
export async function newUser(name = 'User') {
  n++;
  const email = `${name.toLowerCase()}${n}@example.com`;
  const r = await api().post('/api/v1/auth/register').send({ email, password: 'password123', displayName: `${name} ${n}` });
  if (r.status !== 201) throw new Error('register failed ' + JSON.stringify(r.body));
  return { email, token: r.body.accessToken as string, refresh: r.body.refreshToken as string, id: r.body.user.id as string,
    auth: { Authorization: `Bearer ${r.body.accessToken}` } };
}
export async function newAdmin() {
  const u = await newUser('Admin');
  await query("UPDATE users SET role='admin' WHERE id=$1", [u.id]);
  void bcrypt;
  return u;
}
export async function loc(name: string): Promise<number> {
  const [r] = await query('SELECT id FROM locations WHERE name = $1', [name]);
  if (!r) throw new Error('no location ' + name);
  return r.id;
}
export const districtNo = async (name: string): Promise<number> => (await query("SELECT id FROM locations WHERE kind = 'district' AND name = $1", [name]))[0].id;
export const png = (w = 600, h = 400) => sharp({ create: { width: w, height: h, channels: 3, background: '#3366cc' } }).png().toBuffer();

let seq = 0;
export async function post(u: { auth: any }, o: Record<string, string | undefined> = {}, image?: Buffer) {
  seq++;
  let r = api().post('/api/v1/listings').set(u.auth);
  const f: Record<string, string> = { type: 'lost', title: `Item ${seq}`, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined) as [string, string][]) };
  for (const [k, v] of Object.entries(f)) r = r.field(k, v);
  if (image) r = r.attach('image', image, { filename: 'x.png', contentType: 'image/png' });
  return r;
}
export { pool };
