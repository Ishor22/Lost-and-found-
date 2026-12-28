import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db';
import { wrap } from '../lib/http';

export const locationsRouter = Router();
const KINDS = ['province', 'district', 'municipality', 'place'] as const;
const view = (r: any) => ({ id: r.id, kind: r.kind, name: r.name, parentId: r.parent_id,
  hasCoordinates: r.lat != null && r.lng != null,
  path: r.path ?? undefined });

// Children of a parent, provinces when no parent, or everything of one kind (all districts). Cached: reference data changes rarely.
locationsRouter.get('/', wrap(async (req, res) => {
  const q = z.object({
    parentId: z.coerce.number().int().optional(),
    kind: z.enum(KINDS).optional(),
    search: z.string().trim().max(60).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }).parse(req.query);
  res.set('Cache-Control', 'public, max-age=3600');

  if (q.search) {
    const like = `%${q.search.replace(/[\\%_]/g, '\\$&')}%`;
    const rows = await query(
      `SELECT l.*, concat_ws(', ', l.name, p1.name, p2.name) AS path
         FROM locations l
         LEFT JOIN locations p1 ON p1.id = l.parent_id
         LEFT JOIN locations p2 ON p2.id = p1.parent_id AND l.kind IN ('place','municipality')
        WHERE l.name ILIKE $1 AND ($2::text IS NULL OR l.kind = $2)
        ORDER BY (lower(l.name) = lower($3)) DESC, (l.name ILIKE $4) DESC,
                 CASE l.kind WHEN 'place' THEN 0 WHEN 'municipality' THEN 1 WHEN 'district' THEN 2 ELSE 3 END, l.name
        LIMIT $5`, [like, q.kind ?? null, q.search, `${q.search.replace(/[\\%_]/g, '\\$&')}%`, q.limit]);
    return res.json({ items: rows.map(view) });
  }
  const rows = await query(
    `SELECT * FROM locations WHERE (parent_id IS NOT DISTINCT FROM $1 OR ($1::int IS NULL AND $2::text IS NOT NULL)) AND ($2::text IS NULL OR kind = $2) ORDER BY name LIMIT $3`,
    [q.parentId ?? null, q.kind ?? null, q.limit]);
  res.json({ items: rows.map(view) });
}));
