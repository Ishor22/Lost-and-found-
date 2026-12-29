import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { query } from '../src/db';
import fs from 'fs';
import path from 'path';
import { matchSample } from '../src/lib/samples';
import { appRelease } from '../src/appRelease';
import { samples } from '../src/samples';
import { api, districtNo, loc, newAdmin, newUser, pool, png, post, resetDb } from './helpers';

beforeAll(resetDb);
afterAll(() => pool.end());

describe('auth', () => {
  it('registers, logs in, refreshes with rotation, rejects bad password', async () => {
    const reg = await api().post('/api/v1/auth/register').send({ email: 'A@Example.com', password: 'password123', displayName: 'Anu' });
    expect(reg.status).toBe(201);
    expect(reg.body.user.email).toBe('a@example.com');
    expect(JSON.stringify(reg.body)).not.toContain('password');
    const dup = await api().post('/api/v1/auth/register').send({ email: 'a@example.com', password: 'password123', displayName: 'Anu' });
    expect(dup.status).toBe(409);
    expect((await api().post('/api/v1/auth/login').send({ email: 'a@example.com', password: 'wrong-password' })).status).toBe(401);
    const login = await api().post('/api/v1/auth/login').send({ email: 'a@example.com', password: 'password123' });
    expect(login.status).toBe(200);
    const r1 = await api().post('/api/v1/auth/refresh').send({ refreshToken: login.body.refreshToken });
    expect(r1.status).toBe(200);
    expect((await api().post('/api/v1/auth/refresh').send({ refreshToken: login.body.refreshToken })).status).toBe(401); // rotated
    expect((await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${r1.body.accessToken}`)).status).toBe(200);
  });
  it('rejects short passwords', async () => {
    expect((await api().post('/api/v1/auth/register').send({ email: 'b@example.com', password: 'short', displayName: 'Bo' })).status).toBe(400);
  });
});

describe('browsing and posting', () => {
  it('lets anonymous users browse but not post', async () => {
    expect((await api().get('/api/v1/listings')).status).toBe(200);
    expect((await api().post('/api/v1/listings').send({ type: 'lost', title: 'x' })).status).toBe(401);
    expect((await api().get('/api/v1/listings?mine=true')).status).toBe(401);
  });

  it('only the item name is required; location, photo, description, phone are optional', async () => {
    const u = await newUser();
    const r = await post(u, { type: 'found', title: 'Umbrella' });
    expect(r.status).toBe(201);
    expect(r.body.listing.location.label).toBeNull();
    expect(r.body.listing.distanceKm).toBeNull();
    expect(r.body.listing.contact).toMatchObject({ preference: 'message', canCall: false, canMessage: true });
    expect((await post(u, { title: '' })).status).toBe(400);
    expect((await post(u, { title: 'Phone needed', contactPreference: 'phone' })).status).toBe(400);
  });

  it('accepts a custom place name with no recognised location', async () => {
    const u = await newUser();
    const r = await post(u, { title: 'Scarf', customPlace: 'Near the blue tea shop, Dillibazar' });
    expect(r.status).toBe(201);
    expect(r.body.listing.location.label).toBe('Near the blue tea shop, Dillibazar');
    expect(r.body.listing.distanceKm).toBeNull();
  });

  it('prevents duplicate submissions', async () => {
    const u = await newUser();
    expect((await post(u, { title: 'Blue Notebook' })).status).toBe(201);
    expect((await post(u, { title: 'blue notebook' })).status).toBe(409);
  });

  it('stores validated, re-encoded images with thumbnails and rejects fakes/oversize', async () => {
    const u = await newUser();
    const ok = await post(u, { title: 'Keys with photo' }, await png());
    expect(ok.status).toBe(201);
    expect(ok.body.listing.imageUrl).toMatch(/\.webp$/);
    expect(ok.body.listing.thumbUrl).toMatch(/_t\.webp$/);
    const img = await api().get(new URL(ok.body.listing.thumbUrl).pathname);
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toContain('image/webp');
    expect((await post(u, { title: 'Fake image' }, Buffer.from('<?php echo 1; ?>'))).status).toBe(400);
    expect((await post(u, { title: 'Huge image' }, Buffer.alloc(5 * 1024 * 1024, 1))).status).toBe(413);
  });
});

describe('location sorting and distance (no GPS)', () => {
  it('orders by priority tier then real distance; unknown locations last without invented distance', async () => {
    const u = await newUser('Sorter');
    const ids: Record<string, string> = {};
    const mk = async (key: string, o: Record<string, string | undefined>) => { const r = await post(u, { title: `Sort ${key}`, type: 'found', ...o }); expect(r.status).toBe(201); ids[key] = r.body.listing.id; };
    await mk('none', {});
    await mk('custom', { customPlace: 'Somewhere unlisted' });
    await mk('pokhara', { locationId: String(await loc('Lakeside (Pokhara)')) });
    await mk('kirtipur', { locationId: String(await loc('Kirtipur Municipality')) });
    await mk('jawalakhel', { locationId: String(await loc('Jawalakhel')) });
    await mk('ratna', { locationId: String(await loc('Ratna Park')) });
    await mk('thamel', { locationId: String(await loc('Thamel')) });
    await mk('ktmDistrictOnly', { locationId: String(await loc('Kathmandu')) }); // district level: no precise location

    const from = await loc('Thamel');
    const r = await api().get(`/api/v1/listings?type=found&q=Sort&from=${from}`);
    expect(r.status).toBe(200);
    expect(r.body.sortedBy).toBe('nearest');
    const byId = Object.fromEntries(Object.entries(ids).map(([k, v]) => [v, k]));
    const order = r.body.items.map((i: any) => byId[i.id]);
    expect(order.slice(0, 3)).toEqual(['thamel', 'ratna', 'jawalakhel']);          // same place, then nearby by distance
    expect(order.indexOf('kirtipur')).toBeLessThan(order.indexOf('pokhara'));     // same district before other district
    expect(order.indexOf('ktmDistrictOnly')).toBeLessThan(order.indexOf('pokhara'));
    expect(order.slice(-2).sort()).toEqual(['custom', 'none']);                    // unspecified last
    const item = (k: string) => r.body.items.find((i: any) => i.id === ids[k]);
    expect(item('thamel').locationRank).toBe(1);
    expect(item('ratna').locationRank).toBe(2);
    expect(item('ratna').distanceKm).toBeGreaterThan(0.5); expect(item('ratna').distanceKm).toBeLessThan(2.5);
    expect(item('jawalakhel').distanceKm).toBeGreaterThan(4); expect(item('jawalakhel').distanceKm).toBeLessThan(5);
    expect(item('kirtipur').locationRank).toBe(4);
    expect(item('pokhara').locationRank).toBe(5);
    expect(item('pokhara').distanceKm).toBeGreaterThan(130);
    expect(item('none').distanceKm).toBeNull();
    expect(item('custom').distanceKm).toBeNull();
    expect(item('none').locationRank).toBe(6);

    const detail = await api().get(`/api/v1/listings/${ids.pokhara}?from=${from}`);
    expect(detail.body.listing.distanceKm).toBeGreaterThan(130);
    expect(detail.body.listing.location).toMatchObject({ district: 'Kaski', municipality: 'Pokhara Metropolitan City' });
  });

  it('filters by province, district and municipality', async () => {
    const u = await newUser(); await post(u, { title: 'Areaword one', locationId: String(await loc('Thamel')) }); await post(u, { title: 'Areaword two', locationId: String(await loc('Kaski')) }); await post(u, { title: 'Areaword three' });
    const found = async (qs: string) => (await api().get('/api/v1/listings?q=areaword&' + qs)).body.items.map((i: any) => i.title).sort();
    expect(await found(`provinceId=${await loc('Bagmati Province')}`)).toEqual(['Areaword one']);
    expect(await found(`provinceId=${await loc('Gandaki Province')}`)).toEqual(['Areaword two']);
    expect(await found(`districtId=${await loc('Kathmandu')}`)).toEqual(['Areaword one']);
    expect(await found(`municipalityId=${await loc('Kathmandu Metropolitan City')}`)).toEqual(['Areaword one']);
    expect(await found('')).toHaveLength(3);
  });

  it('saves district and specific location, and links a place it knows without inventing one', async () => {
    const u = await newUser(); const districtId = String(await districtNo('Kathmandu'));
    const known = (await post(u, { title: 'Twofield one', districtId, customPlace: 'New  baneshwor, near the bus stop' })).body.listing;
    expect(known.location).toMatchObject({ district: 'Kathmandu', place: 'New Baneshwor', customPlace: 'New  baneshwor, near the bus stop', districtId: Number(districtId) });
    const free = (await post(u, { title: 'Twofield two', districtId, customPlace: 'Near the blue tea shop' })).body.listing;
    expect(free.location).toMatchObject({ district: 'Kathmandu', place: null, municipality: null, label: 'Near the blue tea shop, Kathmandu' });
    const elsewhere = (await post(u, { title: 'Twofield three', districtId: String(await districtNo('Kaski')), customPlace: 'Thamel' })).body.listing;
    expect(elsewhere.location).toMatchObject({ district: 'Kaski', place: null }); // Thamel is not in Kaski
    expect((await post(u, { title: 'Twofield four', districtId })).status).toBe(400);
    expect((await post(u, { title: 'Twofield five', districtId: String(await loc('Thamel')), customPlace: 'x' })).status).toBe(400);
    const old = (await post(u, { title: 'Twofield old', locationId: String(await loc('Thamel')) })).body.listing; // as posted by earlier versions
    const found = async (qs: string) => (await api().get(`/api/v1/listings?q=twofield&districtId=${districtId}&${qs}`)).body.items.map((i: any) => i.title.slice(9)).sort();
    expect(await found('')).toEqual(['old', 'one', 'two']);
    expect(await found('place=NEW%20%20Baneshwor')).toEqual(['one']); expect(await found('place=newbaneshwor')).toEqual(['one']);
    expect(await found('place=bus%20stop,%20baneshwor')).toEqual(['one']); expect(await found('place=thamel')).toEqual(['old']);
    expect(await found('place=tea%25shop')).toEqual([]); expect(await found('place=%20')).toHaveLength(3);
    const moved = await api().patch('/api/v1/listings/' + old.id).set(u.auth).field('districtId', await districtNo('Lalitpur')).field('customPlace', 'Jawalakhel');
    expect(moved.body.listing.location).toMatchObject({ district: 'Lalitpur', customPlace: 'Jawalakhel' });
    const kept = await api().patch('/api/v1/listings/' + old.id).set(u.auth).field('title', 'Twofield renamed');
    expect(kept.body.listing.location).toMatchObject({ district: 'Lalitpur', customPlace: 'Jawalakhel' });
    expect((await api().get('/api/v1/locations?kind=district&limit=100')).body.items).toHaveLength(77);
  });

  it('a form sent twice creates one listing, and nobody can use the number of another person’s form', async () => {
    const u = await newUser(), other = await newUser(); const submissionId = '6f0e4a52-3f0b-4a43-9d5e-0a4f7a1b2c3d';
    const [a, b] = await Promise.all([post(u, { title: 'Sent twice', submissionId }), post(u, { title: 'Sent twice', submissionId })]);
    const c = await post(u, { title: 'Sent twice', submissionId });
    expect([200, 201]).toContain(a.status); expect(new Set([a, b, c].map((r) => r.body.listing?.id ?? submissionId))).toEqual(new Set([submissionId])); expect(c.status).toBe(200);
    expect((await query('SELECT count(*)::int AS n FROM listings WHERE title = $1', ['Sent twice']))[0].n).toBe(1);
    expect((await post(other, { title: 'Not yours', submissionId })).status).toBe(409);
  });

  it('falls back to newest-first without a browsing location', async () => {
    const r = await api().get('/api/v1/listings?type=found&q=Sort');
    expect(r.body.sortedBy).toBe('newest');
    expect(r.body.items[0].title).toBe('Sort ktmDistrictOnly');
    expect(r.body.items.every((i: any) => i.distanceKm === null)).toBe(true);
  });

  it('searches by name, category, district, municipality and place', async () => {
    const u = await newUser('Searcher');
    await post(u, { title: 'Samsung phone', category: 'mobile_phones', locationId: String(await loc('Thamel')) });
    const count = async (qs: string) => (await api().get(`/api/v1/listings?${qs}`)).body.total;
    expect(await count('q=samsung')).toBe(1);
    expect(await count('q=mobile phones')).toBeGreaterThanOrEqual(1);
    expect(await count('category=mobile_phones')).toBe(1);
    expect(await count('q=Thamel&category=mobile_phones')).toBe(1);
    expect(await count('q=Kathmandu Metropolitan&category=mobile_phones')).toBe(1);
    expect(await count(`districtId=${await loc('Kathmandu')}&category=mobile_phones`)).toBe(1);
    expect(await count(`districtId=${await loc('Kaski')}&category=mobile_phones`)).toBe(0);
    expect(await count('q=100%25')).toBe(0); // LIKE wildcards are escaped
  });
});

describe('Android app download', () => {
  it('needs no login and always leads to the current APK', async () => {
    const r = await api().get('/download/apk'); expect(r.status).toBe(302); expect(r.headers.location).toBe(appRelease.apkUrl);
    expect(r.headers['cache-control']).toBe('no-store'); expect(appRelease.apkUrl).toMatch(/^https:.*\.apk$/);
    expect((await api().get('/download')).text).toContain('Download APK');
  });
  it('page, server and app agree on the version', () => {
    const read = (f: string) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
    expect(read('public/download.html')).toContain(`<b id="version">${appRelease.version}</b>`);
    expect(read('../app/pubspec.yaml')).toMatch(new RegExp(`^version: ${appRelease.version.replaceAll('.', '\\.')}\\+`, 'm'));
  });
});

describe('sample pictures', () => {
  it('every item has exactly one picture that exists, and no name belongs to two items', async () => {
    const dir = path.resolve(__dirname, '../public/samples');
    expect(fs.readdirSync(dir).filter((f) => f.endsWith('.webp')).sort()).toEqual(samples.map((s) => s.key + '.webp').sort());
    const all = samples.flatMap((s) => [s.name, ...s.also].map((n) => n.toLowerCase())); expect(new Set(all).size).toBe(all.length);
    for (const s of samples) expect(matchSample(s.name)?.key, s.name).toBe(s.key);
    const r = await api().get('/api/v1/samples'); expect(r.body.items).toHaveLength(samples.length); expect(r.body.items[0]).toEqual({ key: 'wallet', name: 'Wallet', url: '/samples/wallet.webp' });
    expect((await api().get('/samples/pen.webp')).headers['content-type']).toBe('image/webp');
  });
  it('matches names safely', () => {
    const key = (t: string, c?: string) => matchSample(t, c)?.key ?? null;
    expect(['black leather WALLET', 'Wallet black', 'Wallet with keys', 'iPhone 13 Pro Max', 'Bunch of keys', 'Citizenship', 'Jewellery', 'Phone charger', 'Keys lost near temple'].map((t) => key(t)))
      .toEqual(['wallet', 'wallet', 'wallet', 'phone', 'keys', 'id-card', 'jewellery', 'charger', 'keys']);
    for (const t of ['', 'Phone case', 'Samsung TV', 'Sleeping bag', 'Dog collar', 'Penguin', 'Toy car', 'पर्स']) expect(key(t), t).toBeNull();
    expect([key('Nokia 3310', 'mobile_phones'), key('Phone case', 'mobile_phones'), key('Collar', 'pets')]).toEqual(['phone', null, null]);
  });
  it('is stored as a sample, follows the name, and gives way to a real photo', async () => {
    const u = await newUser(); const made = await post(u, { title: 'Black wallet', useSample: 'true' }); const l = made.body.listing;
    // imageUrl stays empty: an app that does not know samples must not show one as a real photo.
    expect(l).toMatchObject({ imageType: 'sample', sample: { key: 'wallet', url: '/samples/wallet.webp' }, imageUrl: null, thumbUrl: null });
    const edit = (f: Record<string, string>, image?: Buffer) => { let r = api().patch('/api/v1/listings/' + l.id).set(u.auth); for (const [k, v] of Object.entries(f)) r = r.field(k, v); return image ? r.attach('image', image, 'x.png') : r; };
    expect((await edit({ title: 'Red pen' })).body.listing.sample.key).toBe('pen');
    expect((await edit({ title: 'Something else' })).body.listing).toMatchObject({ imageType: null, sample: null });
    expect((await edit({ title: 'Watch', useSample: 'true' })).body.listing.sample.key).toBe('watch');
    expect((await edit({}, await png())).body.listing).toMatchObject({ imageType: 'actual', sample: null, imageUrl: expect.stringContaining('/uploads/') });
    expect((await edit({ title: 'Wrist watch' })).body.listing.imageType).toBe('actual'); // a real photo is never replaced by itself
    expect((await edit({ removeImage: 'true', useSample: 'true' })).body.listing.sample.key).toBe('watch');
    expect((await edit({ removeImage: 'true', useSample: 'false' })).body.listing.imageType).toBeNull();
    const both = await post(u, { title: 'Blue pen', useSample: 'true' }, await png()); expect(both.body.listing.imageType).toBe('actual');
    expect((await post(u, { title: 'Umbrella' })).body.listing.imageType).toBeNull(); // only when asked for
    expect((await post(u, { title: 'Strange thing', useSample: 'true' })).body.listing.imageType).toBeNull();
    const forged = await post(u, { title: 'Forged', image_key: 'sample:wallet', sample: 'wallet' }); expect(forged.body.listing.sample).toBeNull();
    expect((await api().delete('/api/v1/listings/' + l.id).set(u.auth)).status).toBe(204);
  });
});

describe('ownership, status and phone privacy', () => {
  it('forbids editing, deleting or changing status of someone else’s listing; allows owner and admin', async () => {
    const owner = await newUser('Owner'); const other = await newUser('Other'); const admin = await newAdmin();
    const l = (await post(owner, { title: 'Owned item', phone: '9812345678', contactPreference: 'both', showPhone: 'true' })).body.listing;
    const url = `/api/v1/listings/${l.id}`;

    expect((await api().patch(url).set(other.auth).send({ title: 'Hacked' })).status).toBe(403);
    expect((await api().post(`${url}/status`).set(other.auth).send({ status: 'closed' })).status).toBe(403);
    expect((await api().delete(url).set(other.auth)).status).toBe(403);
    expect((await api().patch(url).send({ title: 'Anon' })).status).toBe(401);
    expect((await api().get(url)).body.listing.title).toBe('Owned item');

    expect((await api().patch(url).set(owner.auth).send({ title: 'Renamed' })).body.listing.title).toBe('Renamed');
    expect((await api().patch(`/api/v1/admin/listings/${l.id}`).set(other.auth).send({ title: 'x' })).status).toBe(403);
    expect((await api().patch(`/api/v1/admin/listings/${l.id}`).set(admin.auth).send({ title: 'Edited by admin' })).status).toBe(200);
    const notes = await api().get('/api/v1/notifications').set(owner.auth);
    expect(notes.body.items.some((n: any) => n.kind === 'moderation')).toBe(true);

    expect((await api().delete(url).set(owner.auth)).status).toBe(204);
    expect((await api().get(url)).status).toBe(404);
  });

  it('hides returned listings by default but keeps them for the owner', async () => {
    const u = await newUser('Returner');
    const l = (await post(u, { title: 'Returned thing xyz' })).body.listing;
    expect((await api().get('/api/v1/listings?q=xyz')).body.total).toBe(1);
    const r = await api().post(`/api/v1/listings/${l.id}/status`).set(u.auth).send({ status: 'returned' });
    expect(r.body.listing.status).toBe('returned');
    expect((await api().get('/api/v1/listings?q=xyz')).body.total).toBe(0);
    expect((await api().get('/api/v1/listings?mine=true&q=xyz').set(u.auth)).body.total).toBe(1);
    expect((await api().get('/api/v1/listings?q=xyz&status=returned')).body.total).toBe(1);
    expect((await api().post(`/api/v1/listings/${l.id}/status`).set(u.auth).send({ status: 'bogus' })).status).toBe(400);
  });

  it('protects phone numbers: hidden unless the owner allows it', async () => {
    const u = await newUser('Phone');
    const hidden = (await post(u, { title: 'Hidden phone', phone: '9800000001', contactPreference: 'both', showPhone: 'false' })).body.listing;
    const shown = (await post(u, { title: 'Shown phone', phone: '9800000002', contactPreference: 'phone' })).body.listing;
    const anonHidden = (await api().get(`/api/v1/listings/${hidden.id}`)).body.listing.contact;
    expect(anonHidden).toMatchObject({ phone: null, canCall: false, canMessage: true });
    expect((await api().get(`/api/v1/listings/${hidden.id}`).set(u.auth)).body.listing.contact.phone).toBe('9800000001');
    expect((await api().get(`/api/v1/listings/${shown.id}`)).body.listing.contact).toMatchObject({ phone: '9800000002', canCall: true, canMessage: false });
    expect(JSON.stringify((await api().get('/api/v1/listings?q=phone')).body)).not.toContain('9800000001');
    // owner can flip visibility
    const r = await api().patch(`/api/v1/listings/${hidden.id}`).set(u.auth).send({ showPhone: true });
    expect(r.body.listing.contact.canCall).toBe(true);
  });
});

describe('private messaging', () => {
  it('keeps conversations private, supports block and report, and notifies', async () => {
    const owner = await newUser('Poster'); const finder = await newUser('Finder'); const stranger = await newUser('Stranger');
    const l = (await post(owner, { title: 'Messaging item' })).body.listing;
    expect((await api().post(`/api/v1/listings/${l.id}/conversations`).send({ body: 'hi' })).status).toBe(401);
    expect((await api().post(`/api/v1/listings/${l.id}/conversations`).set(owner.auth).send({ body: 'hi me' })).status).toBe(400);

    const start = await api().post(`/api/v1/listings/${l.id}/conversations`).set(finder.auth).send({ body: 'I think I found it' });
    expect(start.status).toBe(201);
    const cid = start.body.conversationId;

    expect((await api().get(`/api/v1/conversations/${cid}/messages`).set(stranger.auth)).status).toBe(404);
    expect((await api().post(`/api/v1/conversations/${cid}/messages`).set(stranger.auth).send({ body: 'spy' })).status).toBe(404);
    expect((await api().get(`/api/v1/conversations/${cid}/messages`)).status).toBe(401);

    const notes = await api().get('/api/v1/notifications').set(owner.auth);
    expect(notes.body.items.find((n: any) => n.kind === 'message')).toBeTruthy();
    expect(notes.body.unread).toBeGreaterThan(0);

    const ownerView = await api().get(`/api/v1/conversations/${cid}/messages`).set(owner.auth);
    expect(ownerView.body.items).toHaveLength(1);
    expect(ownerView.body.items[0].mine).toBe(false);
    expect(JSON.stringify(ownerView.body)).not.toContain(finder.email); // no private account info
    expect((await api().post(`/api/v1/conversations/${cid}/messages`).set(owner.auth).send({ body: 'Describe it please' })).status).toBe(201);
    const list = await api().get('/api/v1/conversations').set(finder.auth);
    expect(list.body.items[0]).toMatchObject({ listingTitle: 'Messaging item', unread: 1 });

    expect((await api().post(`/api/v1/conversations/${cid}/report`).set(finder.auth).send({ reason: 'Asked for money' })).status).toBe(201);
    expect((await api().post(`/api/v1/conversations/${cid}/block`).set(owner.auth)).status).toBe(204);
    expect((await api().post(`/api/v1/conversations/${cid}/messages`).set(finder.auth).send({ body: 'hello?' })).status).toBe(403);
    expect((await api().post(`/api/v1/conversations/${cid}/messages`).set(owner.auth).send({ body: 'hello?' })).status).toBe(403);
    expect((await api().post(`/api/v1/listings/${l.id}/conversations`).set(finder.auth).send({ body: 'again' })).status).toBe(403);
    expect((await api().delete(`/api/v1/conversations/${cid}/block`).set(owner.auth)).status).toBe(204);
    expect((await api().post(`/api/v1/conversations/${cid}/messages`).set(finder.auth).send({ body: 'thanks' })).status).toBe(201);
  });

  it('finds the caller’s own conversation about a listing and nobody else’s', async () => {
    const owner = await newUser(); const a = await newUser(); const b = await newUser();
    const l = (await post(owner, { title: 'Continue me' })).body.listing; const url = `/api/v1/listings/${l.id}/conversations`;
    const cid = (await api().post(url).set(a.auth).send({ body: 'one' })).body.conversationId;
    expect((await api().get(url)).status).toBe(401);
    expect((await api().get(url).set(a.auth)).body).toEqual({ conversationId: cid });
    expect((await api().get(url).set(b.auth)).body).toEqual({ conversationId: null });
    expect((await api().get(url).set(owner.auth)).body).toEqual({ conversationId: null });
    // a very long conversation still shows its newest messages
    await query(`INSERT INTO messages (conversation_id, sender_id, body, created_at) SELECT $1, $2, 'old ' || n, now() - interval '1 day' + n * interval '1 second' FROM generate_series(1, 510) n`, [cid, owner.id]);
    const items = (await api().get(`/api/v1/conversations/${cid}/messages`).set(a.auth)).body.items;
    expect(items).toHaveLength(500); expect(items.at(-1).body).toBe('one'); expect(items.at(-2).body).toBe('old 510');
  });

  it('does not allow messaging phone-only listings', async () => {
    const o = await newUser(); const f = await newUser();
    const l = (await post(o, { title: 'Phone only item', phone: '9811111111', contactPreference: 'phone' })).body.listing;
    expect((await api().post(`/api/v1/listings/${l.id}/conversations`).set(f.auth).send({ body: 'hi' })).status).toBe(403);
  });
});

describe('matching suggestions', () => {
  it('notifies both owners about a possible match, as a suggestion', async () => {
    const lostOwner = await newUser('Loser'); const finder = await newUser('Finder2');
    const where = String(await loc('Lazimpat'));
    const lost = (await post(lostOwner, { type: 'lost', title: 'Brown leather wallet', category: 'wallets', description: 'Has a citizenship card', locationId: where })).body.listing;
    await post(finder, { type: 'found', title: 'Leather wallet brown', category: 'wallets', description: 'citizenship card inside', locationId: where });
    await new Promise((r) => setTimeout(r, 400)); // matching runs after the response
    for (const u of [lostOwner, finder]) {
      const n = (await api().get('/api/v1/notifications').set(u.auth)).body.items.find((x: any) => x.kind === 'match');
      expect(n).toBeTruthy();
      expect(n.body).toContain('only a suggestion');
    }
    const m = await api().get(`/api/v1/listings/${lost.id}/matches`).set(lostOwner.auth);
    expect(m.body.items).toHaveLength(1);
    expect(m.body.disclaimer).toMatch(/suggestions only/i);
    expect((await api().get(`/api/v1/listings/${lost.id}/matches`).set(finder.auth)).status).toBe(403);
  });
});

describe('admin and moderation', () => {
  it('restricts admin API, removes listings, handles reports and suspension', async () => {
    const admin = await newAdmin(); const user = await newUser('Normal'); const bad = await newUser('Bad');
    expect((await api().get('/api/v1/admin/stats')).status).toBe(401);
    expect((await api().get('/api/v1/admin/stats').set(user.auth)).status).toBe(403);
    expect((await api().get('/api/v1/admin/stats').set(admin.auth)).body.stats.users).toBeGreaterThan(2);

    const l = (await post(bad, { title: 'Scam listing zzz' })).body.listing;
    expect((await api().post(`/api/v1/listings/${l.id}/report`).set(user.auth).send({ reason: 'Looks fraudulent' })).status).toBe(201);
    const reports = (await api().get('/api/v1/admin/reports').set(admin.auth)).body.items;
    const rep = reports.find((r: any) => r.targetId === l.id);
    expect(rep.targetLabel).toBe('Scam listing zzz');

    expect((await api().post(`/api/v1/admin/listings/${l.id}/remove`).set(admin.auth).send({ reason: 'Fraud' })).status).toBe(200);
    expect((await api().get('/api/v1/listings?q=zzz')).body.total).toBe(0);
    expect((await api().get(`/api/v1/listings/${l.id}`)).status).toBe(404);
    expect((await api().get(`/api/v1/listings/${l.id}`).set(bad.auth)).body.listing.removedReason).toBe('Fraud');
    expect((await api().get('/api/v1/notifications').set(bad.auth)).body.items.some((n: any) => n.kind === 'moderation')).toBe(true);
    expect((await api().post(`/api/v1/admin/reports/${rep.id}/resolve`).set(admin.auth).send({ status: 'resolved', note: 'removed' })).status).toBe(200);

    expect((await api().post(`/api/v1/admin/users/${bad.id}/suspend`).set(admin.auth).send({ suspended: true, reason: 'Fraud' })).status).toBe(200);
    expect((await api().post('/api/v1/auth/login').send({ email: bad.email, password: 'password123' })).status).toBe(403);
    expect((await api().get('/api/v1/auth/me').set(bad.auth)).status).toBe(403); // existing tokens stop working at once
    expect((await api().post('/api/v1/auth/refresh').send({ refreshToken: bad.refresh })).status).toBe(401);
    expect((await api().post(`/api/v1/admin/users/${admin.id}/suspend`).set(admin.auth).send({ suspended: true })).status).toBe(400);
    expect((await api().get('/api/v1/admin/users?q=normal').set(admin.auth)).body.items.length).toBeGreaterThan(0);
  });

  it('serves the admin dashboard page separately from the API', async () => {
    const r = await api().get('/admin/');
    expect(r.status).toBe(200);
    expect(r.text).toContain('Admin');
  });
});

describe('locations api', () => {
  it('lists provinces, children and searches', async () => {
    const prov = (await api().get('/api/v1/locations')).body.items;
    expect(prov).toHaveLength(7);
    const kathmandu = (await api().get(`/api/v1/locations?search=kathmandu`)).body.items;
    expect(kathmandu.length).toBeGreaterThan(1);
    const thamel = (await api().get('/api/v1/locations?search=thamel')).body.items[0];
    expect(thamel).toMatchObject({ kind: 'place', hasCoordinates: true });
    expect(thamel.path).toContain('Kathmandu Metropolitan City');
    expect((await pool.query("SELECT count(*)::int n FROM locations WHERE kind='district'")).rows[0].n).toBe(77);
    expect((await pool.query("SELECT count(*)::int n FROM locations WHERE kind='province' AND lat IS NOT NULL")).rows[0].n).toBe(0);
  });
});
