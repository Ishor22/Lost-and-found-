import { pool } from './db';
import { localLevels } from './localLevels';
import { districtPlaces, places, provinces } from './locationData';

type Row = { name: string; parent: number | null; lat: number | null; lng: number | null };

/** Idempotent: safe to re-run after adding rows. Inserts one level at a time in bulk, so it is quick over a remote connection. */
export async function seedLocations() {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    /** Adds the missing rows and returns "name|parentId" -> id for the whole level. */
    const ensure = async (kind: string, rows: Row[]) => {
      await c.query(
        `INSERT INTO locations (kind, name, parent_id, lat, lng)
         SELECT $1, x.name, x.parent, x.lat, x.lng
           FROM unnest($2::text[], $3::int[], $4::float8[], $5::float8[]) AS x(name, parent, lat, lng)
          WHERE NOT EXISTS (SELECT 1 FROM locations l WHERE l.kind = $1 AND l.name = x.name AND l.parent_id IS NOT DISTINCT FROM x.parent)`,
        [kind, rows.map((r) => r.name), rows.map((r) => r.parent), rows.map((r) => r.lat), rows.map((r) => r.lng)]);
      const all = await c.query('SELECT id, name, parent_id FROM locations WHERE kind = $1', [kind]);
      return new Map<string, number>(all.rows.map((r) => [`${r.name}|${r.parent_id ?? ''}`, r.id]));
    };

    const provinceIds = await ensure('province', Object.keys(provinces).map((name) => ({ name, parent: null, lat: null, lng: null })));
    const districtRows = Object.entries(provinces).flatMap(([prov, ds]) =>
      Object.entries(ds).map(([name, [lat, lng]]) => ({ name, parent: provinceIds.get(`${prov}|`)!, lat, lng })));
    const districtIds = await ensure('district', districtRows);
    const districtId = new Map(districtRows.map((d) => [d.name, districtIds.get(`${d.name}|${d.parent}`)!]));
    const district = (name: string) => {
      const id = districtId.get(name);
      if (!id) throw new Error(`Unknown district ${name}`);
      return id;
    };

    const levelIds = await ensure('municipality', localLevels.map(([name, d, lat, lng]) => ({ name, parent: district(d), lat, lng })));
    const localLevel = (ref: string) => {
      const [name, d] = ref.split('@');
      const hits = localLevels.filter((l) => l[0] === name && (!d || l[1] === d));
      if (hits.length !== 1) throw new Error(`${hits.length ? 'Ambiguous' : 'Unknown'} local level ${ref}`);
      return levelIds.get(`${name}|${district(hits[0][1])}`)!;
    };
    await ensure('place', [
      ...places.map(([name, level, lat, lng]) => ({ name, parent: localLevel(level), lat, lng })),
      ...districtPlaces.map(([name, d, lat, lng]) => ({ name, parent: district(d), lat, lng })),
    ]);
    await c.query('COMMIT');
  } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
}

if (require.main === module) {
  seedLocations().then(async () => {
    const r = await pool.query('SELECT kind, count(*) FROM locations GROUP BY kind ORDER BY kind');
    console.table(r.rows); await pool.end();
  }).catch((e) => { console.error(e); process.exit(1); });
}
