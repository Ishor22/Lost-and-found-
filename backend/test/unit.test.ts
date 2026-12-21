import { describe, expect, it } from 'vitest';
import { haversineKm, locationRank } from '../src/lib/geo';
import { matchScore } from '../src/lib/matching';

describe('haversine', () => {
  it('is 0 for identical points', () => expect(haversineKm(27.7, 85.3, 27.7, 85.3)).toBe(0));
  it('Kathmandu -> Pokhara is ~143 km straight-line', () => {
    const d = haversineKm(27.7172, 85.324, 28.2096, 83.9856);
    expect(d).toBeGreaterThan(140); expect(d).toBeLessThan(147);
  });
  it('one degree of latitude is ~111 km', () => expect(haversineKm(27, 85, 28, 85)).toBeCloseTo(111.2, 0));
  it('is symmetric', () => expect(haversineKm(27.7, 85.3, 28.2, 84.0)).toBeCloseTo(haversineKm(28.2, 84.0, 27.7, 85.3), 9));
});

describe('locationRank', () => {
  const me = { id: 1, lat: 27.7154, lng: 85.3123, municipalityId: 10, districtId: 20 };
  it('no listing location => rank 6, no distance', () => expect(locationRank(me, null, 5)).toEqual({ rank: 6, km: null }));
  it('same place => rank 1', () => expect(locationRank(me, { ...me }, 5).rank).toBe(1));
  it('nearby => rank 2', () => expect(locationRank(me, { id: 2, lat: 27.72, lng: 85.32, municipalityId: 99, districtId: 99 }, 5).rank).toBe(2));
  it('same municipality (far) => rank 3', () => expect(locationRank(me, { id: 2, lat: 27.9, lng: 85.6, municipalityId: 10, districtId: 20 }, 5).rank).toBe(3));
  it('same district => rank 4, and no distance when coordinates are missing', () => {
    expect(locationRank(me, { id: 2, lat: null, lng: null, municipalityId: 11, districtId: 20 }, 5)).toEqual({ rank: 4, km: null });
  });
  it('other district => rank 5', () => expect(locationRank(me, { id: 2, lat: 28.2, lng: 84, municipalityId: 50, districtId: 60 }, 5).rank).toBe(5));
});

describe('matchScore', () => {
  const base = { category: 'wallets', description: '', location_id: 1, municipality_id: 2, district_id: 3 };
  it('similar wallet in same place scores above threshold', () => {
    const a = { ...base, title: 'Black leather wallet', description: 'contains citizenship card' };
    const b = { ...base, title: 'Black wallet', description: 'found with citizenship card inside' };
    expect(matchScore(a, b)).toBeGreaterThan(0.4);
  });
  it('unrelated names score 0', () => expect(matchScore({ ...base, title: 'Red bicycle' }, { ...base, title: 'Black wallet' })).toBe(0));
  it('same words but different district scores lower', () => {
    const a = { ...base, title: 'Black wallet' };
    expect(matchScore(a, { ...base, title: 'Black wallet', location_id: 9, municipality_id: 9, district_id: 9 })).toBeLessThan(matchScore(a, { ...base, title: 'Black wallet' }));
  });
});
