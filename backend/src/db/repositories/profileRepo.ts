import fs from 'fs';
import os from 'os';
import path from 'path';
import { eq } from 'drizzle-orm';
import { AppProfileRecord } from '@privateprofit/shared';
import { BackendEnv } from '../../config/env';
import { AppError } from '../../middleware/errorHandler';
import { getDb } from '../client';
import { appProfile } from '../schema';

const PROFILE_ROW_ID = 'default';
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_FILENAMES = ['company-logo.png', 'company-logo.jpg'] as const;

export function resolveProfileDataDir(env: BackendEnv): string {
  if (env.PRIVATEPROFIT_USER_DATA_DIR) {
    return env.PRIVATEPROFIT_USER_DATA_DIR;
  }
  if (env.PRIVATEPROFIT_DB_PATH === ':memory:') {
    return path.join(os.tmpdir(), 'privateprofit-test-profile');
  }
  return path.dirname(env.PRIVATEPROFIT_DB_PATH);
}

function readLogoDataUrl(dataDir: string, logoFilename: string | null): string | null {
  if (!logoFilename) return null;
  const safeName = path.basename(logoFilename);
  const fullPath = path.join(dataDir, safeName);
  if (!fs.existsSync(fullPath)) {
    return null;
  }
  const buf = fs.readFileSync(fullPath);
  const mime = safeName.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
  return `data:${mime};base64,${buf.toString('base64')}`;
}

function removeExistingLogos(dataDir: string): void {
  for (const name of LOGO_FILENAMES) {
    const filePath = path.join(dataDir, name);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
}

export function getProfileSqlite(env: BackendEnv): AppProfileRecord {
  const db = getDb();
  const row = db
    .select()
    .from(appProfile)
    .where(eq(appProfile.id, PROFILE_ROW_ID))
    .get();

  if (!row) {
    return {
      configured: false,
      companyName: '',
      logoDataUrl: null,
      wizardCompleted: false,
      updatedAt: null,
    };
  }

  const dataDir = resolveProfileDataDir(env);
  return {
    configured: row.companyName.trim().length > 0,
    companyName: row.companyName,
    logoDataUrl: readLogoDataUrl(dataDir, row.logoFilename),
    wizardCompleted: row.wizardCompleted,
    updatedAt: row.updatedAt,
  };
}

export function updateProfileSqlite(
  env: BackendEnv,
  input: { companyName: string; wizardCompleted?: boolean },
): AppProfileRecord {
  const db = getDb();
  const companyName = input.companyName.trim();
  if (!companyName) {
    throw new AppError('Company name is required.', 400, 'VALIDATION_ERROR');
  }
  if (companyName.length > 120) {
    throw new AppError('Company name must be 120 characters or fewer.', 400, 'VALIDATION_ERROR');
  }

  const now = new Date().toISOString();
  const existing = db
    .select()
    .from(appProfile)
    .where(eq(appProfile.id, PROFILE_ROW_ID))
    .get();

  if (!existing) {
    db.insert(appProfile)
      .values({
        id: PROFILE_ROW_ID,
        companyName,
        logoFilename: null,
        wizardCompleted: input.wizardCompleted ?? false,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  } else {
    db.update(appProfile)
      .set({
        companyName,
        wizardCompleted: input.wizardCompleted ?? existing.wizardCompleted,
        updatedAt: now,
      })
      .where(eq(appProfile.id, PROFILE_ROW_ID))
      .run();
  }

  return getProfileSqlite(env);
}

function parseAndValidateLogoDataUrl(dataUrl: string): {
  ext: 'png' | 'jpg';
  buffer: Buffer;
} {
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new AppError('Logo must be a valid PNG or JPG image.', 400, 'INVALID_LOGO_FORMAT');
  }

  const subtype = match[1];
  const base64Data = match[2];
  const buffer = Buffer.from(base64Data, 'base64');

  if (buffer.length === 0) {
    throw new AppError('Logo file is empty.', 400, 'INVALID_LOGO_FORMAT');
  }
  if (buffer.length > MAX_LOGO_BYTES) {
    throw new AppError('Logo image must be 2 MB or smaller.', 400, 'LOGO_TOO_LARGE');
  }

  const isPng =
    buffer.length >= 4 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpeg =
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff;

  if (subtype === 'png' && !isPng) {
    throw new AppError('Invalid PNG image file.', 400, 'INVALID_LOGO_FORMAT');
  }
  if (subtype === 'jpeg' && !isJpeg) {
    throw new AppError('Invalid JPG image file.', 400, 'INVALID_LOGO_FORMAT');
  }

  return {
    ext: subtype === 'png' ? 'png' : 'jpg',
    buffer,
  };
}

export function uploadProfileLogoSqlite(env: BackendEnv, dataUrl: string): AppProfileRecord {
  const { ext, buffer } = parseAndValidateLogoDataUrl(dataUrl);
  const dataDir = resolveProfileDataDir(env);
  fs.mkdirSync(dataDir, { recursive: true });
  removeExistingLogos(dataDir);

  const logoFilename = ext === 'png' ? 'company-logo.png' : 'company-logo.jpg';
  fs.writeFileSync(path.join(dataDir, logoFilename), buffer);

  const db = getDb();
  const now = new Date().toISOString();
  const existing = db
    .select()
    .from(appProfile)
    .where(eq(appProfile.id, PROFILE_ROW_ID))
    .get();

  if (!existing) {
    db.insert(appProfile)
      .values({
        id: PROFILE_ROW_ID,
        companyName: '',
        logoFilename,
        wizardCompleted: false,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  } else {
    db.update(appProfile)
      .set({
        logoFilename,
        updatedAt: now,
      })
      .where(eq(appProfile.id, PROFILE_ROW_ID))
      .run();
  }

  return getProfileSqlite(env);
}

export function deleteProfileLogoSqlite(env: BackendEnv): AppProfileRecord {
  const dataDir = resolveProfileDataDir(env);
  removeExistingLogos(dataDir);

  const db = getDb();
  const existing = db
    .select()
    .from(appProfile)
    .where(eq(appProfile.id, PROFILE_ROW_ID))
    .get();

  if (existing) {
    db.update(appProfile)
      .set({
        logoFilename: null,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(appProfile.id, PROFILE_ROW_ID))
      .run();
  }

  return getProfileSqlite(env);
}
