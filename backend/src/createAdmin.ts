import bcrypt from 'bcryptjs';
import { pool } from './db';

// Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run create-admin
async function main() {
  const email = process.env.ADMIN_EMAIL, pw = process.env.ADMIN_PASSWORD;
  if (!email || !pw || pw.length < 12) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 12 chars)');
  const hash = await bcrypt.hash(pw, 12);
  await pool.query(
    `INSERT INTO users (email, password_hash, display_name, role) VALUES (lower($1), $2, 'Administrator', 'admin')
     ON CONFLICT (lower(email)) DO UPDATE SET role='admin', password_hash=EXCLUDED.password_hash`, [email, hash]);
  console.log(`Admin ready: ${email}`);
  await pool.end();
}
main().catch((e) => { console.error(e.message); process.exit(1); });
