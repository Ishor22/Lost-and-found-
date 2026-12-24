import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { pool } from './db';
import { config } from './config';

const dir = path.resolve(__dirname, '..', 'migrations');

export async function pendingMigrations(): Promise<string[]> {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
  const done = new Set((await pool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  return files.filter((f) => !done.has(f));
}

export async function migrate(opts: { backup?: boolean } = {}) {
  const pending = await pendingMigrations();
  if (!pending.length) { console.log('No pending migrations'); return; }

  // Spec §17: take a database backup before production migrations.
  if (opts.backup) {
    const out = path.resolve(process.env.BACKUP_DIR ?? 'backups', `pre-migrate-${new Date().toISOString().replace(/[:.]/g, '-')}.dump`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    console.log(`Backing up database to ${out}`);
    execFileSync('pg_dump', ['--format=custom', '--file', out, config.databaseUrl], { stdio: 'inherit' });
  }
  for (const f of pending) {
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(sql);
      await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]);
      await c.query('COMMIT');
      console.log(`Applied ${f}`);
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
  }
}

if (require.main === module) {
  migrate({ backup: config.isProd && process.env.SKIP_BACKUP !== '1' })
    .then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
}
