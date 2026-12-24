// Vercel build step. Only production builds prepare the database; previews never touch it.
async function main() {
  const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (process.env.VERCEL_ENV !== 'production') return console.log('Not a production build: database setup skipped');
  if (!url) return console.log('No database connected yet: setup skipped');
  process.env.DATABASE_URL = url; // the direct connection, for migrations
  process.env.NODE_ENV = 'production';
  const [{ setup }, { pool }] = await Promise.all([import('./setup.js'), import('./db.js')]);
  try { await setup(); } finally { await pool.end(); }
}
main().catch((e) => { console.error(`Database setup failed: ${e.message}`); process.exit(1); });
