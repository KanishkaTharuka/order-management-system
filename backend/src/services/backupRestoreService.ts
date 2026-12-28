import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { BackupInspectResponse, BackupRestoreResponse } from '@privateprofit/shared';
import {
  closeSqliteDatabase,
  getSqliteInstance,
  initSqliteDatabase,
  resolveMigrationsFolder,
} from '../db/client';
import { AppError } from '../middleware/errorHandler';

const REQUIRED_TABLES = [
  'orders',
  'products',
  'locations',
  'finance_entries',
  'finance_settings',
  '__drizzle_migrations',
] as const;

const SQLITE_MAGIC = 'SQLite format 3\0';

interface DrizzleJournal {
  entries?: Array<{ idx?: number; when?: number; tag?: string }>;
}

function getInstalledMigrationInfo(): { count: number; maxWhen: number } {
  const migrationsFolder = resolveMigrationsFolder();
  const journalPath = path.join(migrationsFolder, 'meta', '_journal.json');
  if (!fs.existsSync(journalPath)) {
    return { count: 0, maxWhen: 0 };
  }
  const raw = fs.readFileSync(journalPath, 'utf8');
  const parsed = JSON.parse(raw) as DrizzleJournal;
  const entries = parsed.entries ?? [];
  const maxWhen = entries.reduce((max, entry) => Math.max(max, Number(entry.when ?? 0)), 0);
  return { count: entries.length, maxWhen };
}

function formatSafetyTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function assertValidSqliteHeader(filePath: string): void {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
    if (bytesRead < 16 || buf.toString('utf8', 0, 16) !== SQLITE_MAGIC) {
      throw new AppError(
        'The selected file is not a valid PrivateProfit SQLite database.',
        400,
        'INVALID_BACKUP_FILE',
      );
    }
  } finally {
    fs.closeSync(fd);
  }
}

export function inspectRestoreBackup(filePath: string): BackupInspectResponse {
  const resolvedPath = path.resolve(filePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new AppError('Selected backup file could not be found.', 400, 'FILE_NOT_FOUND');
  }

  const stat = fs.statSync(resolvedPath);
  if (!stat.isFile()) {
    throw new AppError('Selected path is not a file.', 400, 'INVALID_BACKUP_FILE');
  }

  assertValidSqliteHeader(resolvedPath);

  let backupDb: Database.Database | null = null;
  try {
    backupDb = new Database(resolvedPath, { readonly: true, fileMustExist: true });

    const tableRows = backupDb
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all() as Array<{ name: string }>;
    const tableSet = new Set(tableRows.map((r) => r.name));

    const missingTables = REQUIRED_TABLES.filter((t) => !tableSet.has(t));
    if (missingTables.length > 0) {
      throw new AppError(
        'The selected database is not a valid PrivateProfit backup (missing required tables).',
        400,
        'INVALID_BACKUP_FILE',
      );
    }

    const installed = getInstalledMigrationInfo();
    const migRows = backupDb
      .prepare('SELECT created_at FROM __drizzle_migrations')
      .all() as Array<{ created_at: number }>;

    const backupMaxWhen = migRows.reduce(
      (max, row) => Math.max(max, Number(row.created_at ?? 0)),
      0,
    );

    if (
      installed.count > 0 &&
      (migRows.length > installed.count || backupMaxWhen > installed.maxWhen)
    ) {
      throw new AppError(
        'This backup was created by a newer version of PrivateProfit. Please update the app before restoring it.',
        400,
        'NEWER_APP_VERSION',
      );
    }

    const ordersCountRow = backupDb
      .prepare('SELECT COUNT(*) AS cnt FROM orders')
      .get() as { cnt: number };
    const productsCountRow = backupDb
      .prepare('SELECT COUNT(*) AS cnt FROM products')
      .get() as { cnt: number };
    const latestOrderRow = backupDb
      .prepare('SELECT MAX(imported_date) AS latest FROM orders')
      .get() as { latest: string | null };

    return {
      fileName: path.basename(resolvedPath),
      fileSizeBytes: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      ordersCount: Number(ordersCountRow?.cnt ?? 0),
      productsCount: Number(productsCountRow?.cnt ?? 0),
      latestOrderDate: latestOrderRow?.latest ?? null,
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      'Unable to read the selected file as a PrivateProfit SQLite backup.',
      400,
      'INVALID_BACKUP_FILE',
    );
  } finally {
    if (backupDb) {
      try {
        backupDb.close();
      } catch {
        // Ignore close errors
      }
    }
  }
}

export async function restoreFromBackup(
  sourcePath: string,
  currentDbPath: string,
  userDataDir: string,
): Promise<BackupRestoreResponse> {
  if (currentDbPath === ':memory:') {
    throw new AppError(
      'Cannot restore over an in-memory database.',
      400,
      'RESTORE_NOT_SUPPORTED',
    );
  }

  const resolvedSource = path.resolve(sourcePath);
  const resolvedTarget = path.resolve(currentDbPath);

  // 1. Validate backup file before touching current DB
  inspectRestoreBackup(resolvedSource);

  // 2. Save automatic safety copy of current DB before replacing
  const backupsDir = path.join(userDataDir, 'backups');
  fs.mkdirSync(backupsDir, { recursive: true });
  const safetyBackupPath = path.join(
    backupsDir,
    `privateprofit-before-restore-${formatSafetyTimestamp()}.db`,
  );
  await getSqliteInstance().backup(safetyBackupPath);

  // 3. Close active SQLite connection, remove WAL/SHM, replace DB, and re-run migrations
  closeSqliteDatabase();
  try {
    for (const suffix of ['-wal', '-shm']) {
      const sidecar = `${resolvedTarget}${suffix}`;
      if (fs.existsSync(sidecar)) {
        fs.unlinkSync(sidecar);
      }
    }

    fs.copyFileSync(resolvedSource, resolvedTarget);
    // Re-open and automatically run any pending Drizzle migrations on older-version backups
    initSqliteDatabase(resolvedTarget);

    return {
      ok: true,
      safetyBackupPath,
      restoredFrom: resolvedSource,
    };
  } catch (err) {
    // Roll back to safety copy so the user never loses their current DB
    try {
      for (const suffix of ['-wal', '-shm']) {
        const sidecar = `${resolvedTarget}${suffix}`;
        if (fs.existsSync(sidecar)) {
          fs.unlinkSync(sidecar);
        }
      }
      if (fs.existsSync(safetyBackupPath)) {
        fs.copyFileSync(safetyBackupPath, resolvedTarget);
      }
      initSqliteDatabase(resolvedTarget);
    } catch {
      // Best-effort rollback
    }
    throw err instanceof AppError
      ? err
      : new AppError(
          err instanceof Error ? `Restore failed: ${err.message}` : 'Restore failed.',
          500,
          'RESTORE_FAILED',
        );
  }
}
