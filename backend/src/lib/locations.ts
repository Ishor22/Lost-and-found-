import { query } from '../db';

export type ResolvedLocation = {
  id: number; kind: string; name: string; lat: number | null; lng: number | null;
  provinceId: number | null; districtId: number | null; municipalityId: number | null;
};

/**
 * District and "Specific Location" of the posting form. When the text starts with a place or municipality of that district that is
 * in the location data ("New Baneshwor, near the bus stop"), the listing is linked to it. Otherwise only the district is known.
 */
export async function resolveDistrict(districtId: number, specific: string): Promise<ResolvedLocation | null> {
  const district = await resolveLocation(districtId);
  if (district?.kind !== 'district') return null;
  const name = specific.split(',')[0].replace(/\s+/g, ' ').trim();
  const [known] = await query<{ id: number }>(
    `SELECT l.id FROM locations l LEFT JOIN locations m ON m.id = l.parent_id
      WHERE (l.parent_id = $1 OR m.parent_id = $1) AND l.kind IN ('place','municipality') AND $2 <> ''
        AND lower($2) IN (lower(l.name), lower(regexp_replace(l.name, ' (Sub-Metropolitan City|Metropolitan City|Rural Municipality|Municipality)$', '')))
      ORDER BY (l.kind = 'place') DESC, l.id LIMIT 1`, [districtId, name]);
  return known ? resolveLocation(known.id) : district;
}

/** Resolves a location id plus its ancestors (province/district/municipality). */
export async function resolveLocation(id: number): Promise<ResolvedLocation | null> {
  const rows = await query<any>(
    `WITH RECURSIVE chain AS (
       SELECT id, kind, name, parent_id, lat, lng, 0 AS depth FROM locations WHERE id = $1
       UNION ALL
       SELECT l.id, l.kind, l.name, l.parent_id, l.lat, l.lng, c.depth + 1 FROM locations l JOIN chain c ON l.id = c.parent_id
     ) SELECT * FROM chain ORDER BY depth`, [id]);
  if (!rows.length) return null;
  const self = rows[0];
  const of = (k: string) => rows.find((r: any) => r.kind === k)?.id ?? null;
  return { id: self.id, kind: self.kind, name: self.name, lat: self.lat, lng: self.lng,
    provinceId: of('province'), districtId: of('district'), municipalityId: of('municipality') };
}
