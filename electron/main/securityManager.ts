import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { app, safeStorage } from 'electron';
import { PinStatusResponse } from '@toms/shared';

interface StoredSecurityPayload {
  pinHash?: string; // format: "<hexSalt>:<hexScrypt64>"
  atlasUri?: string;
}

interface SecurityFileEnvelope {
  encrypted: boolean;
  data: string;
}

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;

let failedAttempts = 0;
let lockoutUntil = 0;
let sessionUnlocked = false;

function getSecurityFilePath(): string {
  return path.join(app.getPath('userData'), 'toms-security.json');
}

function readPayload(): StoredSecurityPayload {
  const filePath = getSecurityFilePath();
  if (!fs.existsSync(filePath)) {
    return {};
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const envelope = JSON.parse(raw) as SecurityFileEnvelope;
    if (envelope.encrypted) {
      if (!safeStorage.isEncryptionAvailable()) {
        return {};
      }
      const decrypted = safeStorage.decryptString(Buffer.from(envelope.data, 'base64'));
      return JSON.parse(decrypted) as StoredSecurityPayload;
    }
    return JSON.parse(envelope.data) as StoredSecurityPayload;
  } catch {
    return {};
  }
}

function writePayload(payload: StoredSecurityPayload): void {
  const filePath = getSecurityFilePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const serialized = JSON.stringify(payload);

  if (safeStorage.isEncryptionAvailable()) {
    const encryptedBuf = safeStorage.encryptString(serialized);
    const envelope: SecurityFileEnvelope = {
      encrypted: true,
      data: encryptedBuf.toString('base64'),
    };
    fs.writeFileSync(filePath, JSON.stringify(envelope, null, 2), 'utf8');
    return;
  }

  // Fallback stores only hashed PIN (never plaintext); avoid storing raw Atlas URI unencrypted
  const safePayload: StoredSecurityPayload = {
    pinHash: payload.pinHash,
  };
  const envelope: SecurityFileEnvelope = {
    encrypted: false,
    data: JSON.stringify(safePayload),
  };
  fs.writeFileSync(filePath, JSON.stringify(envelope, null, 2), 'utf8');
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function comparePin(pin: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(pin, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function getPinStatus(): PinStatusResponse {
  const payload = readPayload();
  const configured = Boolean(payload.pinHash);
  return {
    configured,
    locked: configured ? !sessionUnlocked : true,
    storageProtected: safeStorage.isEncryptionAvailable(),
  };
}

export function setupPin(pin: string): { ok: boolean; error?: string } {
  if (!/^\d{4,8}$/.test(pin)) {
    return { ok: false, error: 'PIN must be 4 to 8 digits.' };
  }
  const payload = readPayload();
  if (payload.pinHash) {
    return { ok: false, error: 'PIN is already configured. Use change PIN instead.' };
  }
  writePayload({ ...payload, pinHash: hashPin(pin) });
  sessionUnlocked = true;
  failedAttempts = 0;
  return { ok: true };
}

export function verifyPin(pin: string): { ok: boolean; error?: string; retryAfterSeconds?: number } {
  const now = Date.now();
  if (lockoutUntil > now) {
    const remaining = Math.ceil((lockoutUntil - now) / 1000);
    return {
      ok: false,
      error: `Too many failed attempts. Wait ${remaining}s before retrying.`,
      retryAfterSeconds: remaining,
    };
  }

  const payload = readPayload();
  if (!payload.pinHash) {
    return { ok: false, error: 'No PIN configured yet.' };
  }

  if (comparePin(pin, payload.pinHash)) {
    failedAttempts = 0;
    lockoutUntil = 0;
    sessionUnlocked = true;
    return { ok: true };
  }

  failedAttempts += 1;
  if (failedAttempts >= MAX_FAILED_ATTEMPTS) {
    lockoutUntil = Date.now() + LOCKOUT_MS;
    failedAttempts = 0;
    return {
      ok: false,
      error: 'Too many failed attempts. Locked for 30 seconds.',
      retryAfterSeconds: 30,
    };
  }

  return { ok: false, error: 'Incorrect PIN.' };
}

export function isSessionUnlocked(): boolean {
  const payload = readPayload();
  if (!payload.pinHash) {
    return false;
  }
  return sessionUnlocked;
}

export function lockSession(): void {
  sessionUnlocked = false;
}

export function changePin(
  currentPin: string,
  newPin: string,
): { ok: boolean; error?: string } {
  if (!/^\d{4,8}$/.test(newPin)) {
    return { ok: false, error: 'New PIN must be 4 to 8 digits.' };
  }
  const check = verifyPin(currentPin);
  if (!check.ok) {
    return check;
  }
  const payload = readPayload();
  writePayload({ ...payload, pinHash: hashPin(newPin) });
  return { ok: true };
}

export function getStoredAtlasUri(): string | null {
  const payload = readPayload();
  return payload.atlasUri ?? null;
}

export function saveAtlasUri(uri: string): { ok: boolean; error?: string } {
  const trimmed = uri.trim();
  if (!trimmed.startsWith('mongodb+srv://') && !trimmed.startsWith('mongodb://')) {
    return { ok: false, error: 'URI must start with mongodb+srv:// or mongodb://' };
  }
  if (!safeStorage.isEncryptionAvailable()) {
    return {
      ok: false,
      error: 'OS credential encryption is unavailable on this system. Use .env instead.',
    };
  }
  const payload = readPayload();
  writePayload({ ...payload, atlasUri: trimmed });
  return { ok: true };
}
