import bcrypt from 'bcryptjs';
import { pool } from './db';

/** Creates the admin account, or makes an existing account the admin with this password (its old sessions are ended). */
export async function createAdmin(email: string | undefined, password: string | undefined) {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !password || password.length < 12) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 12 chars)');
  }
  const hash = await bcrypt.hash(password, 12);
  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, display_name, role) VALUES (lower($1), $2, 'Administrator', 'admin')
     ON CONFLICT (lower(email)) DO UPDATE SET role='admin', password_hash=EXCLUDED.password_hash RETURNING id`, [email.trim(), hash]);
  await pool.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [rows[0].id]);
}

// Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run create-admin
if (require.main === module) {
  createAdmin(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD)
    .then(() => { console.log('Admin account ready'); return pool.end(); })
    .catch((e) => { console.error(e.message); process.exit(1); });
}
