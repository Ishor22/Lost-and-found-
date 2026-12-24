import { pool } from './db';
import { seedDemoListings } from './lib/demo';

seedDemoListings().then((n) => { console.log(`Demo listings added: ${n}`); return pool.end(); })
  .catch((e) => { console.error(e.message); process.exit(1); });
