import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The production storage driver is selected by BLOB_STORE_ID or BLOB_READ_WRITE_TOKEN.
process.env.BLOB_READ_WRITE_TOKEN = 'test-token-not-real';
const store = new Map<string, number>();
vi.mock('@vercel/blob', () => ({
  put: vi.fn(async (pathname: string, body: Buffer, opts: any) => {
    expect(opts.access).toBe('public');
    expect(['image/webp']).toContain(opts.contentType);
    const url = `https://store123.public.blob.vercel-storage.com/${pathname.replace('.webp', '')}-abc${store.size}.webp`;
    store.set(url, body.length);
    return { url, pathname, contentType: opts.contentType };
  }),
  del: vi.fn(async (url: string) => { store.delete(url); }),
}));

const h = await import('./helpers');
const { api, newUser, newAdmin, post, png, resetDb, pool } = h;
const blob = await import('@vercel/blob');

beforeAll(resetDb);
afterAll(() => pool.end());

describe('Vercel Blob image storage', () => {
  it('is used for either way Vercel connects a store, and only then', async () => {
    const driver = async (env: Record<string, string>) => {
      vi.resetModules(); vi.stubEnv('BLOB_READ_WRITE_TOKEN', ''); vi.stubEnv('BLOB_STORE_ID', '');
      for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
      const { config } = await import('../src/config');
      vi.unstubAllEnvs();
      return config.storage.driver;
    };
    expect(await driver({ BLOB_STORE_ID: 'store_x' })).toBe('blob');
    expect(await driver({ BLOB_READ_WRITE_TOKEN: 'x' })).toBe('blob');
    expect(await driver({})).toBe('local');
  });

  it('stores Blob URLs in the database and returns them to clients', async () => {
    const u = await newUser();
    const r = await post(u, { title: 'Blob photo' }, await png());
    expect(r.status).toBe(201);
    expect(r.body.listing.imageUrl).toMatch(/^https:\/\/store123\.public\.blob\.vercel-storage\.com\/listings\/.+\.webp$/);
    expect(r.body.listing.thumbUrl).toMatch(/_t-abc\d+\.webp$/);
    const [row] = (await pool.query('SELECT image_key, thumb_key FROM listings WHERE id=$1', [r.body.listing.id])).rows;
    expect(row.image_key).toBe(r.body.listing.imageUrl);
    expect(store.size).toBe(2);
    // The write token is server-side only: never present in any API response.
    expect(JSON.stringify(r.body)).not.toContain('test-token-not-real');
  });

  it('rejects non-images before anything reaches Blob', async () => {
    const u = await newUser();
    const before = vi.mocked(blob.put).mock.calls.length;
    expect((await post(u, { title: 'Bad file' }, Buffer.from('not an image'))).status).toBe(400);
    expect((await post(u, { title: 'Too big' }, Buffer.alloc(5 * 1024 * 1024, 1))).status).toBe(413);
    expect(vi.mocked(blob.put).mock.calls.length).toBe(before);
  });

  it('deletes Blob images when the owner deletes a listing, but not when a stranger tries', async () => {
    const owner = await newUser(); const other = await newUser();
    const l = (await post(owner, { title: 'To delete' }, await png())).body.listing;
    const sizeBefore = store.size;
    expect((await api().delete(`/api/v1/listings/${l.id}`).set(other.auth)).status).toBe(403);
    expect(store.size).toBe(sizeBefore);
    expect(store.has(l.imageUrl)).toBe(true);
    expect((await api().delete(`/api/v1/listings/${l.id}`).set(owner.auth)).status).toBe(204);
    expect(store.has(l.imageUrl)).toBe(false);
    expect(store.has(l.thumbUrl)).toBe(false);
    expect((await pool.query('SELECT image_key FROM listings WHERE id=$1', [l.id])).rows[0].image_key).toBeNull();
  });

  it('deletes the old image when a photo is replaced or removed; admin can delete any listing', async () => {
    const owner = await newUser(); const admin = await newAdmin();
    const l = (await post(owner, { title: 'Replace me' }, await png())).body.listing;
    const r = await api().patch(`/api/v1/listings/${l.id}`).set(owner.auth).attach('image', await png(300, 300), { filename: 'n.png', contentType: 'image/png' });
    expect(r.status).toBe(200);
    expect(store.has(l.imageUrl)).toBe(false);
    expect(store.has(r.body.listing.imageUrl)).toBe(true);
    const r2 = await api().patch(`/api/v1/listings/${l.id}`).set(owner.auth).send({ removeImage: true });
    expect(r2.body.listing.imageUrl).toBeNull();
    expect(store.has(r.body.listing.imageUrl)).toBe(false);
    const l2 = (await post(owner, { title: 'Admin deletes' }, await png())).body.listing;
    expect((await api().delete(`/api/v1/listings/${l2.id}`).set(admin.auth)).status).toBe(204);
    expect(store.has(l2.imageUrl)).toBe(false);
  });
});
