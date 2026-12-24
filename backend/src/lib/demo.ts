import fs from 'fs/promises';
import path from 'path';
import { query, tx } from '../db';
import { demoListings } from '../demoData';
import { deleteImages, processAndStoreImage } from './images';
import { resolveLocation } from './locations';

const STEP = 'demo_listings';
// ".invalid" can never be a real address, and "!" is not a valid hash, so nobody can log in to this account.
const DEMO_EMAIL = 'demo@found-and-lost.invalid';

/** Adds the demo listings once. Returns how many were added (0 when this was already done, even if they were removed since). */
export async function seedDemoListings(): Promise<number> {
  if ((await query('SELECT 1 FROM setup_steps WHERE name = $1', [STEP])).length) return 0;

  const rows: unknown[][] = [];
  const stored: string[] = [];
  try {
    for (const [i, d] of demoListings.entries()) {
      const [loc] = await query<{ id: number }>(`SELECT id FROM locations WHERE name = $1 AND kind IN ('place','municipality')`, [d.location]);
      const l = loc && (await resolveLocation(loc.id));
      if (!l) throw new Error(`Unknown demo location ${d.location}`);
      const img = await processAndStoreImage(await fs.readFile(path.resolve(__dirname, '..', '..', 'demo', 'photos', `${d.photo}.jpg`)));
      stored.push(img.imageKey, img.thumbKey);
      rows.push([d.type, d.title, d.category, d.description, d.daysAgo ?? null, l.id, l.provinceId, l.districtId, l.municipalityId, img.imageKey, img.thumbKey, i]);
    }
    const added = await tx(async (c) => {
      // Claiming the step first makes two simultaneous runs safe: the second one waits here and then adds nothing.
      const claimed = await c.query('INSERT INTO setup_steps (name) VALUES ($1) ON CONFLICT DO NOTHING', [STEP]);
      if (!claimed.rowCount) return 0;
      const owner = await c.query(
        `INSERT INTO users (email, password_hash, display_name, is_demo) VALUES ($1, '!', 'Demo', true) RETURNING id`, [DEMO_EMAIL]);
      for (const r of rows) {
        await c.query(
          `INSERT INTO listings (owner_id, is_demo, type, title, category, description, event_date, location_id, province_id, district_id, municipality_id, image_key, thumb_key, created_at)
           VALUES ($1, true, $2, $3, $4, $5, current_date - $6::int, $7, $8, $9, $10, $11, $12, now() - $13::int * interval '1 minute')`,
          [owner.rows[0].id, ...r]);
      }
      return rows.length;
    });
    if (!added) await deleteImages(stored);
    return added;
  } catch (e) {
    await deleteImages(stored);
    throw e;
  }
}

/** Permanently deletes every demo listing and its photos. */
export async function deleteAllDemoListings(): Promise<number> {
  const rows = await query<{ image_key: string | null; thumb_key: string | null; visible: boolean }>(
    'DELETE FROM listings WHERE is_demo RETURNING image_key, thumb_key, deleted_at IS NULL AS visible');
  await deleteImages(rows.flatMap((r) => [r.image_key, r.thumb_key]));
  return rows.filter((r) => r.visible).length;
}
