import { isSampleKey, sampleOf } from './samples';
import { storage } from './storage';

export const CATEGORIES = ['mobile_phones','wallets','bags','documents','keys','jewelry','money','vehicles','pets','other'] as const;

/** Columns selected by every listing query (aliases: li=listings, l=location, d=district, m=municipality, p=province, u=owner). */
export const LISTING_SELECT = `
  li.*, u.display_name AS poster_name,
  l.kind AS loc_kind, l.name AS loc_name, l.lat AS loc_lat, l.lng AS loc_lng,
  p.name AS province_name, d.name AS district_name, m.name AS municipality_name,
  (CASE WHEN l.kind = 'place' THEN l.name END) AS place_name`;
export const LISTING_JOINS = `
  JOIN users u ON u.id = li.owner_id
  LEFT JOIN locations l ON l.id = li.location_id
  LEFT JOIN locations p ON p.id = li.province_id
  LEFT JOIN locations d ON d.id = li.district_id
  LEFT JOIN locations m ON m.id = li.municipality_id`;

export function locationLabel(r: any): string | null {
  const parts = (r.custom_place && r.district_name ? [r.custom_place, r.district_name] : [r.place_name, r.custom_place, r.municipality_name, r.district_name]).filter(Boolean);
  const uniq = parts.filter((v, i) => parts.indexOf(v) === i);
  return uniq.length ? uniq.slice(0, 3).join(', ') : null;
}

export function listingView(r: any, viewer?: { id: string; role: string }) {
  const isOwner = viewer?.id === r.owner_id;
  const isAdmin = viewer?.role === 'admin';
  const phoneVisible = !!r.phone && (r.show_phone || isOwner || isAdmin);
  const actual = !isSampleKey(r.image_key);
  const prefAllowsCall = r.contact_pref !== 'message';
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    category: r.category,
    description: r.description,
    eventDate: r.event_date ? new Date(r.event_date).toISOString().slice(0, 10) : null,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    // Only a photo of the item itself. A sample is sent separately, so nothing can show it as a real photo by mistake.
    imageUrl: actual && r.image_key ? storage.url(r.image_key) : null,
    thumbUrl: actual && r.thumb_key ? storage.url(r.thumb_key) : null,
    sample: sampleOf(r.image_key),
    imageType: !r.image_key ? null : actual ? 'actual' : 'sample',
    isDemo: r.is_demo === true,
    posterName: r.poster_name,
    isOwner,
    location: {
      id: r.location_id ?? null,
      province: r.province_name ?? null,
      district: r.district_name ?? null,
      districtId: r.district_id ?? null,
      municipality: r.municipality_name ?? null,
      place: r.place_name ?? null,
      customPlace: r.custom_place ?? null,
      label: locationLabel(r),
    },
    // Only set when both coordinates exist; never invented.
    distanceKm: r.distance_km != null ? Math.round(Number(r.distance_km) * 10) / 10 : null,
    contact: {
      preference: r.contact_pref,
      canCall: !r.is_demo && prefAllowsCall && !!r.phone && (r.show_phone || isOwner || isAdmin),
      canMessage: !r.is_demo && r.contact_pref !== 'phone',
      phone: phoneVisible ? r.phone : null,
      showPhone: isOwner || isAdmin ? r.show_phone : undefined,
    },
    ...(isOwner || isAdmin ? { removedAt: r.removed_at, removedReason: r.removed_reason } : {}),
  };
}

/** Lists never carry phone numbers of other people: a number is only sent with the opened item. */
export function withoutPhone(v: ReturnType<typeof listingView>) {
  return v.isOwner ? v : { ...v, contact: { ...v.contact, phone: null, canCall: false } };
}
