const isProd = process.env.NODE_ENV === 'production';
export const isServerless = !!process.env.VERCEL;

function required(name: string, devDefault?: string): string {
  const v = process.env[name] ?? (isProd ? undefined : devDefault);
  if (!v) throw new Error(`Missing required env var ${name}`);
  return v;
}

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 8080),
  databaseUrl: process.env.DATABASE_URL || process.env.POSTGRES_URL || required('DATABASE_URL', 'postgres://postgres:postgres@localhost:5432/foundlost'),
  jwtSecret: required('JWT_SECRET', 'dev-only-secret-change-me'),
  accessTokenTtlSec: 30 * 60,
  refreshTokenTtlDays: 30,
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? `http://localhost:${process.env.PORT ?? 8080}`,
  // Vercel Hobby request bodies are limited to 4.5 MB, so uploads are capped just below that.
  maxImageBytes: 4 * 1024 * 1024,
  storage: {
    // Vercel connects a store either by BLOB_STORE_ID (short-lived OIDC credentials, handled by @vercel/blob) or by a long-lived token.
    driver: (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN ? 'blob' : 'local') as 'blob' | 'local',
    localDir: process.env.UPLOAD_DIR ?? 'uploads',
  },
  nearbyKm: 5,
};
if (config.isProd && config.jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 chars in production');
