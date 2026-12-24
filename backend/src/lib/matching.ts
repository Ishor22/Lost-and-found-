import { query } from '../db';
import { notify } from './notify';

const STOP = new Set(['the','a','an','of','and','or','in','on','at','my','i','is','was','near','with','to','for','lost','found','from','it','has','have']);

export function tokens(s: string): Set<string> {
  return new Set(
    s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((t) => t.length > 1 && !STOP.has(t)),
  );
}
function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

export type MatchInput = {
  title: string; category: string; description: string;
  location_id: number | null; municipality_id: number | null; district_id: number | null;
};

/** 0..1 similarity. A suggestion only — never proof of ownership. */
export function matchScore(a: MatchInput, b: MatchInput): number {
  const titleSim = jaccard(tokens(a.title), tokens(b.title));
  if (titleSim === 0) return 0; // must share at least one meaningful word in the name
  const descSim = jaccard(tokens(a.description), tokens(b.description));
  const cat = a.category === b.category && a.category !== 'other' ? 1 : 0;
  let loc = 0;
  if (a.location_id != null && a.location_id === b.location_id) loc = 1;
  else if (a.municipality_id != null && a.municipality_id === b.municipality_id) loc = 0.8;
  else if (a.district_id != null && a.district_id === b.district_id) loc = 0.5;
  return 0.45 * titleSim + 0.2 * cat + 0.15 * descSim + 0.2 * loc;
}

export const MATCH_THRESHOLD = 0.4;

const COLS = 'id, owner_id, type, title, category, description, location_id, municipality_id, district_id, is_demo';

/** Finds opposite-type active listings that look similar and notifies both owners. */
export async function findAndNotifyMatches(listingId: string): Promise<void> {
  const [me] = await query<any>(`SELECT ${COLS} FROM listings WHERE id = $1`, [listingId]);
  if (!me || me.is_demo) return; // demo listings never match real reports
  const other = me.type === 'lost' ? 'found' : 'lost';
  const candidates = await query<any>(
    `SELECT ${COLS} FROM listings
      WHERE type = $1 AND status = 'active' AND deleted_at IS NULL AND removed_at IS NULL AND NOT is_demo AND owner_id <> $2
        AND (category = $3 OR district_id IS NOT DISTINCT FROM $4 OR $3 = 'other')
      ORDER BY created_at DESC LIMIT 300`,
    [other, me.owner_id, me.category, me.district_id]);
  const scored = candidates.map((c) => ({ c, s: matchScore(me, c) }))
    .filter((x) => x.s >= MATCH_THRESHOLD).sort((x, y) => y.s - x.s).slice(0, 3);
  for (const { c, s } of scored) {
    const lost = me.type === 'lost' ? me : c;
    const found = me.type === 'found' ? me : c;
    const ins = await query(
      `INSERT INTO match_suggestions (lost_listing_id, found_listing_id, score) VALUES ($1,$2,$3)
       ON CONFLICT DO NOTHING RETURNING 1`, [lost.id, found.id, s]);
    if (!ins.length) continue;
    await notify(me.owner_id, 'match', 'Possible match found',
      `"${c.title}" might be related to your listing "${me.title}". Please check carefully — this is only a suggestion.`, { listingId: c.id });
    await notify(c.owner_id, 'match', 'Possible match found',
      `"${me.title}" might be related to your listing "${c.title}". Please check carefully — this is only a suggestion.`, { listingId: me.id });
  }
}
