import { query } from '../db';

export type ResolvedLocation = {
  id: number; kind: string; name: string; lat: number | null; lng: number | null;
  provinceId: number | null; districtId: number | null; municipalityId: number | null;
};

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
