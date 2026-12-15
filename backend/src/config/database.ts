import mongoose from 'mongoose';
import { ensureAdAutoIndexMigration } from '../models/FinanceEntry';
import { seedLocationsIfEmpty } from '../services/locationSeeder';

let currentConfiguredUri: string | null = null;
let lastConnectionError: string | null = null;
let listenersRegistered = false;

function sanitizeMongoError(err: unknown): string {
  const rawMsg = err instanceof Error ? err.message : 'MongoDB connection failed';
  return rawMsg.replace(/mongodb(\+srv)?:\/\/[^@]+@/gi, 'mongodb$1://***:***@');
}

function registerConnectionListeners(): void {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    lastConnectionError = null;
  });

  mongoose.connection.on('reconnected', () => {
    lastConnectionError = null;
    console.log('[TOMS DB] Reconnected to MongoDB Atlas.');
  });

  mongoose.connection.on('disconnected', () => {
    if (currentConfiguredUri && !lastConnectionError) {
      lastConnectionError = 'MongoDB Atlas connection lost. Check your network or Atlas status.';
    }
    console.warn('[TOMS DB] Disconnected from MongoDB Atlas.');
  });

  mongoose.connection.on('error', (err) => {
    lastConnectionError = sanitizeMongoError(err);
    console.error('[TOMS DB] Connection error:', lastConnectionError);
  });
}

export interface DatabaseStatus {
  configured: boolean;
  connected: boolean;
  message: string;
}

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

export function getDatabaseStatus(): DatabaseStatus {
  const configured = Boolean(currentConfiguredUri && currentConfiguredUri.trim().length > 0);
  const connected = isDatabaseConnected();

  if (!configured) {
    return {
      configured: false,
      connected: false,
      message: 'MongoDB Atlas URI not configured. Add MONGODB_URI to .env or Settings.',
    };
  }

  if (connected) {
    return {
      configured: true,
      connected: true,
      message: 'Connected to MongoDB Atlas.',
    };
  }

  return {
    configured: true,
    connected: false,
    message: lastConnectionError ?? 'Connecting to MongoDB Atlas...',
  };
}

export async function connectDatabase(uri?: string): Promise<boolean> {
  const trimmed = uri?.trim();
  currentConfiguredUri = trimmed || null;

  if (!trimmed) {
    lastConnectionError = null;
    return false;
  }

  // Enforce TLS for Atlas SRV or validate connection string format safely
  if (!trimmed.startsWith('mongodb+srv://') && !trimmed.startsWith('mongodb://')) {
    lastConnectionError = 'Invalid MongoDB connection string format.';
    throw new Error(lastConnectionError);
  }

  try {
    registerConnectionListeners();
    await mongoose.connect(trimmed, {
      serverSelectionTimeoutMS: 8000,
      maxPoolSize: 10,
      tls: trimmed.startsWith('mongodb+srv://') ? true : undefined,
    });
    lastConnectionError = null;
    console.log('[TOMS DB] Connected to MongoDB Atlas.');
    await seedLocationsIfEmpty();
    await ensureAdAutoIndexMigration();
    return true;
  } catch (err) {
    // Strip credentials before logging/storing message
    lastConnectionError = sanitizeMongoError(err);
    console.error('[TOMS DB] Connection failed:', lastConnectionError);
    return false;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
