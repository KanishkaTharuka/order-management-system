import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { BackendEnv } from '../config/env';
import { closeSqliteDatabase, initSqliteDatabase } from '../db/client';

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('Company Profile API (/api/v1/profile)', () => {
  let tempDir: string;
  let testEnv: BackendEnv;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'privateprofit-profile-test-'));
    testEnv = {
      NODE_ENV: 'test',
      BACKEND_HOST: '127.0.0.1',
      BACKEND_PORT: 0,
      PRIVATEPROFIT_API_TOKEN: 'test-token-with-sufficient-length',
      CORS_ORIGINS: 'http://localhost:5173',
      PRIVATEPROFIT_DB_PATH: ':memory:',
      PRIVATEPROFIT_USER_DATA_DIR: tempDir,
    };
    initSqliteDatabase(':memory:');
    app = createApp(testEnv);
  });

  afterEach(() => {
    closeSqliteDatabase();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns unconfigured profile initially', async () => {
    const res = await request(app)
      .get('/api/v1/profile')
      .set('Authorization', `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      configured: false,
      companyName: '',
      logoDataUrl: null,
      wizardCompleted: false,
      updatedAt: null,
    });
  });

  it('validates and updates company name and wizardCompleted', async () => {
    const invalid = await request(app)
      .put('/api/v1/profile')
      .set('Authorization', `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`)
      .send({ companyName: '   ' });

    expect(invalid.status).toBe(400);

    const res = await request(app)
      .put('/api/v1/profile')
      .set('Authorization', `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`)
      .send({ companyName: 'KaniBiz Store', wizardCompleted: true });

    expect(res.status).toBe(200);
    expect(res.body.configured).toBe(true);
    expect(res.body.companyName).toBe('KaniBiz Store');
    expect(res.body.wizardCompleted).toBe(true);
    expect(res.body.logoDataUrl).toBeNull();
  });

  it('uploads, returns, and deletes a PNG logo', async () => {
    const dataUrl = `data:image/png;base64,${TINY_PNG_BASE64}`;

    const uploadRes = await request(app)
      .post('/api/v1/profile/logo')
      .set('Authorization', `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`)
      .send({ dataUrl });

    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.logoDataUrl).toBe(dataUrl);
    expect(fs.existsSync(path.join(tempDir, 'company-logo.png'))).toBe(true);

    const delRes = await request(app)
      .delete('/api/v1/profile/logo')
      .set('Authorization', `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`);

    expect(delRes.status).toBe(200);
    expect(delRes.body.logoDataUrl).toBeNull();
    expect(fs.existsSync(path.join(tempDir, 'company-logo.png'))).toBe(false);
  });

  it('rejects invalid logo format and oversized logos (>2MB)', async () => {
    const badFormat = await request(app)
      .post('/api/v1/profile/logo')
      .set('Authorization', `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`)
      .send({ dataUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=' });

    expect(badFormat.status).toBe(400);
    expect(badFormat.body.error).toBe('INVALID_LOGO_FORMAT');

    const oversizedPayload = Buffer.alloc(2 * 1024 * 1024 + 10, 0x41);
    oversizedPayload[0] = 0x89;
    oversizedPayload[1] = 0x50;
    oversizedPayload[2] = 0x4e;
    oversizedPayload[3] = 0x47;

    const tooLarge = await request(app)
      .post('/api/v1/profile/logo')
      .set('Authorization', `Bearer ${testEnv.PRIVATEPROFIT_API_TOKEN}`)
      .send({ dataUrl: `data:image/png;base64,${oversizedPayload.toString('base64')}` });

    expect(tooLarge.status).toBe(400);
    expect(tooLarge.body.error).toBe('LOGO_TOO_LARGE');
  });
});
