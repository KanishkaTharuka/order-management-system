import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema';

export type AppDb = BetterSQLite3Database<typeof schema>;

export interface SqliteConnection {
  db: AppDb;
  sqlite: Database.Database;
  dbPath: string;
}

let activeConnection: SqliteConnection | null = null;

export function resolveMigrationsFolder(): string {
  const candidates = [
    path.resolve(__dirname, './migrations'),
    path.resolve(__dirname, '../../src/db/migrations'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Drizzle migrations folder not found. Checked: ${candidates.join(', ')}`,
  );
}

function configurePragmas(sqlite: Database.Database, isMemory: boolean): void {
  if (!isMemory) {
    sqlite.pragma('journal_mode = WAL');
  }
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
}

export function openSqliteConnection(dbPath: string): SqliteConnection {
  const isMemory = dbPath === ':memory:';
  if (!isMemory) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath);
  configurePragmas(sqlite, isMemory);

  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: resolveMigrationsFolder() });

  return { db, sqlite, dbPath };
}

export function initSqliteDatabase(dbPath: string): SqliteConnection {
  if (activeConnection && activeConnection.dbPath === dbPath) {
    return activeConnection;
  }
  if (activeConnection) {
    closeSqliteDatabase();
  }
  activeConnection = openSqliteConnection(dbPath);
  return activeConnection;
}

export function isSqliteInitialized(): boolean {
  return activeConnection !== null;
}

export function getDb(): AppDb {
  if (!activeConnection) {
    throw new Error('SQLite database has not been initialized. Call initSqliteDatabase() first.');
  }
  return activeConnection.db;
}

export function getSqliteInstance(): Database.Database {
  if (!activeConnection) {
    throw new Error('SQLite database has not been initialized. Call initSqliteDatabase() first.');
  }
  return activeConnection.sqlite;
}

export function closeSqliteDatabase(): void {
  if (activeConnection) {
    activeConnection.sqlite.close();
    activeConnection = null;
  }
}

export function createInMemoryTestDb(): SqliteConnection {
  return openSqliteConnection(':memory:');
}
