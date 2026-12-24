import { config } from './config';
import { createAdmin } from './createAdmin';
import { pool, query } from './db';
import { seedDemoListings } from './lib/demo';
import { migrate, pendingMigrations } from './migrate';
import { seedLocations } from './seedLocations';

/**
 * Prepares the production database. Safe to run on every deployment:
 *  - a database that belongs to something else is never touched;
 *  - once real data exists, new migrations are refused here, because they need a verified backup first
 *    (the "Migrate production database" GitHub workflow takes one);
 *  - locations are only added, demo listings are added once, and an admin is only created when there is none.
 */
export async function setup(log: (m: string) => void = console.log) {
  const has = async (t: string) => (await query('SELECT to_regclass($1) IS NOT NULL AS ok', [`public.${t}`]))[0].ok as boolean;
  if (!(await has('schema_migrations'))) {
    const [{ n }] = await query(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`);
    if (n > 0) throw new Error('This database already contains tables from another project. Connect a new, empty Neon database instead.');
  }
  const pending = await pendingMigrations();
  if (pending.length && (await has('users')) && (await query('SELECT 1 FROM users LIMIT 1')).length) {
    throw new Error(`Database has data and needs a backup before: ${pending.join(', ')}. Run the "Migrate production database" workflow, then redeploy.`);
  }
  await migrate();
  await seedLocations();
  log('Database ready');

  if (config.isProd && config.storage.driver !== 'blob') log('Demo listings skipped: Vercel Blob is not connected yet');
  else {
    // Example listings must never keep the real site offline; nothing is saved on failure and the next deployment tries again.
    try { log(`Demo listings added: ${await seedDemoListings()}`); } catch (e) { log(`Demo listings NOT added: ${(e as Error).message}`); }
  }

  const [{ admins }] = await query(`SELECT count(*)::int AS admins FROM users WHERE role = 'admin'`);
  if (admins) log('Admin account exists');
  else if (process.env.ADMIN_EMAIL || process.env.ADMIN_PASSWORD) {
    await createAdmin(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
    log('Admin account created');
  } else log('No admin yet: set ADMIN_EMAIL and ADMIN_PASSWORD, then redeploy');
}
