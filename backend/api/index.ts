import { createApp } from '../src/app';

// Vercel serverless entry: one Express app handles every /api/* and /health request.
export default createApp();
