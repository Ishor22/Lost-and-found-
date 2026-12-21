const R = 6371.0088; // mean Earth radius, km
const rad = (d: number) => (d * Math.PI) / 180;

/** Haversine great-circle distance in kilometres. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export type Place = {
  id: number; lat: number | null; lng: number | null;
  municipalityId: number | null; districtId: number | null;
};

/**
 * Location priority (spec §6):
 * 1 same recognised place, 2 nearby (<= nearbyKm), 3 same municipality,
 * 4 same district, 5 other districts, 6 location not specified.
 * Mirrors the SQL ranking in routes/listings.ts (covered by tests).
 */
export function locationRank(user: Place | null, item: Place | null, nearbyKm: number): { rank: number; km: number | null } {
  if (!item) return { rank: 6, km: null };
  if (!user) return { rank: 6, km: null };
  const km = user.lat != null && user.lng != null && item.lat != null && item.lng != null
    ? haversineKm(user.lat, user.lng, item.lat, item.lng) : null;
  if (user.id === item.id) return { rank: 1, km: km ?? 0 };
  if (km != null && km <= nearbyKm) return { rank: 2, km };
  if (user.municipalityId != null && user.municipalityId === item.municipalityId) return { rank: 3, km };
  if (user.districtId != null && user.districtId === item.districtId) return { rank: 4, km };
  return { rank: 5, km };
}
