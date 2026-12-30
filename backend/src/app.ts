import path from 'path';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { authRouter } from './routes/auth';
import { adminRouter } from './routes/admin';
import { conversationsRouter, listingMessagesRouter } from './routes/conversations';
import { listingsRouter } from './routes/listings';
import { locationsRouter } from './routes/locations';
import { notificationsRouter } from './routes/notifications';
import { samplesRouter } from './routes/samples';
import { appRelease } from './appRelease';
import { errorHandler } from './lib/http';
import { localUploadDir } from './lib/storage';
import { query } from './db';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1)); // correct client IPs for rate limiting behind a proxy
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://*.public.blob.vercel-storage.com'], connectSrc: ["'self'"],
      frameAncestors: ["'none'"], objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"],
    } },
  }));
  app.use(cors());
  app.use(express.json({ limit: '50kb' }));

  app.get('/health', async (_req, res) => { await query('SELECT 1'); res.json({ ok: true }); });

  const api = express.Router();
  api.use('/auth', authRouter);
  api.use('/locations', locationsRouter);
  api.use('/samples', samplesRouter);
  api.use('/listings/:id/conversations', listingMessagesRouter);
  api.use('/listings', listingsRouter);
  api.use('/conversations', conversationsRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/admin', adminRouter);
  app.use('/api/v1', api);

  // Always the current Android app. Printed QR codes lead to /download, so both addresses must stay.
  app.get('/download/apk', (_req, res) => { res.set('Cache-Control', 'no-store').redirect(302, appRelease.apkUrl); });
  app.get('/download', (_req, res) => { res.sendFile(path.resolve(__dirname, '..', 'public', 'download.html')); }); // on Vercel: vercel.json

  for (const page of ['privacy-policy', 'terms', 'delete-account']) { // on Vercel: vercel.json
    app.get('/' + page, (_req, res) => { res.sendFile(path.resolve(__dirname, '..', 'public', page + '.html')); });
  }

  if (localUploadDir) app.use('/uploads', express.static(localUploadDir, { maxAge: '365d', immutable: true, index: false }));
  // Website + admin dashboard. On Vercel these are served by the CDN straight from public/;
  // this keeps local development and tests identical.
  app.use(express.static(path.resolve(__dirname, '..', 'public'), { index: 'index.html' }));

  app.use((_req, res) => { res.status(404).json({ error: 'Not found' }); });
  app.use(errorHandler);
  return app;
}
