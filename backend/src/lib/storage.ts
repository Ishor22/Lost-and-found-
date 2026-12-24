import fs from 'fs/promises';
import path from 'path';
import { del, put } from '@vercel/blob';
import { config } from '../config';

/**
 * Image storage. Production uses Vercel Blob (server-side credentials only, never sent to clients);
 * local development and tests fall back to a folder on disk.
 * DB columns hold the public URL (Blob) or a relative key (local); url() resolves either.
 */
export interface Storage {
  /** Stores bytes; returns the value to persist in the database. */
  put(key: string, data: Buffer, contentType: string): Promise<string>;
  remove(keyOrUrl: string): Promise<void>;
  url(keyOrUrl: string): string;
}

class LocalStorage implements Storage {
  private root = path.resolve(config.storage.localDir);
  async put(key: string, data: Buffer) {
    const p = path.join(this.root, key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, data);
    return key;
  }
  async remove(key: string) { await fs.rm(path.join(this.root, key), { force: true }); }
  url(key: string) { return /^https?:\/\//.test(key) ? key : `${config.publicBaseUrl}/uploads/${key}`; }
  get dir() { return this.root; }
}

class BlobStorage implements Storage {
  async put(key: string, data: Buffer, contentType: string) {
    const r = await put(key, data, { access: 'public', contentType, addRandomSuffix: true, cacheControlMaxAge: 31536000 });
    return r.url;
  }
  async remove(url: string) { if (/^https?:\/\//.test(url)) await del(url); }
  url(url: string) { return url; }
}

export const storage: Storage = config.storage.driver === 'blob' ? new BlobStorage() : new LocalStorage();
export const localUploadDir = storage instanceof LocalStorage ? storage.dir : null;
