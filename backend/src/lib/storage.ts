import fs from 'fs/promises';
import path from 'path';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { config } from '../config';

export interface Storage {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  remove(key: string): Promise<void>;
  url(key: string): string;
}

class LocalStorage implements Storage {
  private root = path.resolve(config.storage.localDir);
  async put(key: string, data: Buffer) {
    const p = path.join(this.root, key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, data);
  }
  async remove(key: string) { await fs.rm(path.join(this.root, key), { force: true }); }
  url(key: string) { return `${config.publicBaseUrl}/uploads/${key}`; }
  get dir() { return this.root; }
}

class S3Storage implements Storage {
  private s3 = new S3Client({
    region: config.storage.s3Region,
    endpoint: config.storage.s3Endpoint,
    forcePathStyle: !!config.storage.s3Endpoint,
  });
  async put(key: string, data: Buffer, contentType: string) {
    await this.s3.send(new PutObjectCommand({
      Bucket: config.storage.s3Bucket!, Key: key, Body: data, ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    }));
  }
  async remove(key: string) { await this.s3.send(new DeleteObjectCommand({ Bucket: config.storage.s3Bucket!, Key: key })); }
  url(key: string) {
    const base = config.storage.s3PublicBaseUrl ?? `https://${config.storage.s3Bucket}.s3.${config.storage.s3Region}.amazonaws.com`;
    return `${base.replace(/\/$/, '')}/${key}`;
  }
}

export const storage: Storage = config.storage.driver === 's3' ? new S3Storage() : new LocalStorage();
export const localUploadDir = storage instanceof LocalStorage ? storage.dir : null;
