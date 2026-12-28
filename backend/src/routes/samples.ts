import { Router } from 'express';
import { z } from 'zod';
import { matchSample, sampleView } from '../lib/samples';
import { samples } from '../samples';

export const samplesRouter = Router();
samplesRouter.use((_req, res, next) => { res.set('Cache-Control', 'public, max-age=3600'); next(); });

/** Every supported item with its one picture. */
samplesRouter.get('/', (_req, res) => { res.json({ items: samples.map(sampleView) }); });

/** The picture for an item name as typed in the posting form; null when there is no fitting one. */
samplesRouter.get('/match', (req, res) => {
  const q = z.object({ title: z.string().max(200).default(''), category: z.string().max(40).optional() }).parse(req.query);
  const s = matchSample(q.title, q.category);
  res.json({ sample: s && sampleView(s) });
});
