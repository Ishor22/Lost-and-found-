const isProd = process.env.NODE_ENV === 'production';

function required(name: string, devDefault?: string): string {
  const v = process.env[name] ?? (isProd ? undefined : devDefault);
  if (!v) throw new Error(`Missing required env var ${name}`);
  return v;
}

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 8080),
  databaseUrl: required('DATABASE_URL', 'postgres://postgres:postgres@localhost:5432/foundlost'),
  jwtSecret: required('JWT_SECRET', 'dev-only-secret-change-me'),
  accessTokenTtlSec: 30 * 60,
  refreshTokenTtlDays: 30,
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? `http://localhost:${process.env.PORT ?? 8080}`,
  maxImageBytes: 5 * 1024 * 1024,
  storage: {
    driver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3',
    localDir: process.env.UPLOAD_DIR ?? 'uploads',
    s3Bucket: process.env.S3_BUCKET,
    s3Region: process.env.S3_REGION ?? 'auto',
    s3Endpoint: process.env.S3_ENDPOINT, // e.g. Cloudflare R2 / MinIO
    s3PublicBaseUrl: process.env.S3_PUBLIC_BASE_URL, // CDN or bucket public URL
  },
  nearbyKm: 5,
};
if (config.isProd && config.jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 chars in production');
