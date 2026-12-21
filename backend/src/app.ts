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
import { errorHandler } from './lib/http';
import { localUploadDir } from './lib/storage';
import { query } from './db';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1)); // correct client IPs for rate limiting behind a proxy
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })); // images are loaded by the app/dashboard
  app.use(cors());
  app.use(express.json({ limit: '50kb' }));

  app.get('/health', async (_req, res) => { await query('SELECT 1'); res.json({ ok: true }); });

  const api = express.Router();
  api.use('/auth', authRouter);
  api.use('/locations', locationsRouter);
  api.use('/listings/:id/conversations', listingMessagesRouter);
  api.use('/listings', listingsRouter);
  api.use('/conversations', conversationsRouter);
  api.use('/notifications', notificationsRouter);
  api.use('/admin', adminRouter);
  app.use('/api/v1', api);

  if (localUploadDir) app.use('/uploads', express.static(localUploadDir, { maxAge: '365d', immutable: true, index: false }));
  // Admin dashboard is a separate static page (own URL, not part of the app navigation).
  app.use('/admin', express.static(path.resolve(__dirname, '..', 'admin'), { index: 'index.html' }));

  app.use((_req, res) => { res.status(404).json({ error: 'Not found' }); });
  app.use(errorHandler);
  return app;
}
