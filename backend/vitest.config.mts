import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/foundlost_test',
      JWT_SECRET: 'test-secret-test-secret-test-secret-123',
      BCRYPT_COST: '4',
      AUTH_RATE_LIMIT: '1000',
      POST_RATE_LIMIT: '1000',
      MESSAGE_RATE_LIMIT: '1000',
      UPLOAD_DIR: process.env.TEST_UPLOAD_DIR ?? '.test-uploads',
      PUBLIC_BASE_URL: process.env.TEST_BASE_URL ?? 'http://localhost:18080',
      NODE_ENV: 'test',
    },
  },
});
