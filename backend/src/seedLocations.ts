import { pool } from './db';
import { districtPlaces, municipalities, places, provinces } from './locationData';

/** Idempotent: safe to re-run after adding rows to locationData.ts. */
export async function seedLocations() {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const ensure = async (kind: string, name: string, parent: number | null, lat: number | null, lng: number | null) => {
      const found = await c.query('SELECT id FROM locations WHERE kind=$1 AND name=$2 AND parent_id IS NOT DISTINCT FROM $3', [kind, name, parent]);
      if (found.rows[0]) return found.rows[0].id as number;
      const ins = await c.query('INSERT INTO locations (kind,name,parent_id,lat,lng) VALUES ($1,$2,$3,$4,$5) RETURNING id', [kind, name, parent, lat, lng]);
      return ins.rows[0].id as number;
    };
    const districtId = new Map<string, number>();
    for (const [prov, dists] of Object.entries(provinces)) {
      const pid = await ensure('province', prov, null, null, null);
      for (const [d, [lat, lng]] of Object.entries(dists)) districtId.set(d, await ensure('district', d, pid, lat, lng));
    }
    const muniId = new Map<string, number>();
    for (const [name, district, lat, lng] of municipalities) {
      const did = districtId.get(district);
      if (!did) throw new Error(`Unknown district ${district}`);
      muniId.set(name, await ensure('municipality', name, did, lat, lng));
    }
    for (const [name, muni, lat, lng] of places) {
      const mid = muniId.get(muni);
      if (!mid) throw new Error(`Unknown municipality ${muni}`);
      await ensure('place', name, mid, lat, lng);
    }
    for (const [name, district, lat, lng] of districtPlaces) {
      await ensure('place', name, districtId.get(district)!, lat, lng);
    }
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}

if (require.main === module) {
  seedLocations().then(async () => {
    const r = await pool.query('SELECT kind, count(*) FROM locations GROUP BY kind ORDER BY kind');
    console.table(r.rows); await pool.end();
  }).catch((e) => { console.error(e); process.exit(1); });
}
