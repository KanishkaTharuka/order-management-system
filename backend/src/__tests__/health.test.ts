import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';

const testEnv: BackendEnv = {
  NODE_ENV: 'test',
  BACKEND_HOST: '127.0.0.1',
  BACKEND_PORT: 0,
  PRIVATEPROFIT_API_TOKEN: 'test-token-with-sufficient-length',
  CORS_ORIGINS: 'http://localhost:5173',
};

describe('Backend health & session token protection', () => {
  const app = createApp(testEnv);

  it('returns 200 OK on /api/health without exposing PII', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database.configured).toBe(false);
  });

  it('rejects /api/v1/system/info without bearer token', async () => {
    const res = await request(app).get('/api/v1/system/info');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('UNAUTHORIZED');
  });

  it('allows /api/v1/system/info with valid bearer token', async () => {
    const res = await request(app)
      .get('/api/v1/system/info')
      .set('Authorization', `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.body.appName).toBe('PrivateProfit');
  });
});
