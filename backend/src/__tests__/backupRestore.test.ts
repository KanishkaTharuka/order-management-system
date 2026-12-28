import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
  closeSqliteDatabase,
  getDb,
  initSqliteDatabase,
} from '../db/client';
import { orders, products } from '../db/schema';
import { inspectRestoreBackup, restoreFromBackup } from '../services/backupRestoreService';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-restore-test-'));
  tempDirs.push(dir);
  return dir;
}

function seedMinimalOrder(orderId: string, customerName: string, importedDate: string) {
  const db = getDb();
  db.insert(orders)
    .values({
      id: `id-${orderId}`,
      orderId,
      dedupeKey: `dk-${orderId}`,
      customerName,
      phoneNumber: '0770000001',
      secondaryPhoneNumber: '',
      address: '10 Main Rd, Colombo',
      province: 'Western Province',
      district: 'Colombo',
      city: 'Colombo',
      product: 'Mini Mop',
      quantity: 1,
      orderAmountCents: 150000,
      status: 'PENDING',
      priority: 'MEDIUM',
      callOutcome: 'NONE',
      notes: '',
      importedDate,
      version: 1,
      createdAt: importedDate,
      updatedDate: importedDate,
    })
    .run();
}

function seedMinimalProduct(id: string, name: string) {
  const db = getDb();
  const now = new Date().toISOString();
  db.insert(products)
    .values({
      id,
      name,
      costPriceCents: 50000,
      sellingPriceCents: 150000,
      stockQuantity: 10,
      createdAt: now,
      updatedAt: now,
    })
    .run();
}

describe('Backup validation and restore flow', () => {
  afterEach(() => {
    closeSqliteDatabase();
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('validates a valid backup and rejects non-SQLite, wrong-schema, and newer-version files', () => {
    const dir = makeTempDir();
    const validDbPath = path.join(dir, 'valid-backup.db');
    initSqliteDatabase(validDbPath);
    seedMinimalOrder('ORD-1', 'Kasun Perera', '2026-12-20T10:00:00.000Z');
    seedMinimalProduct('prod-1', 'Mini Mop');
    closeSqliteDatabase();

    const info = inspectRestoreBackup(validDbPath);
    expect(info.fileName).toBe('valid-backup.db');
    expect(info.ordersCount).toBe(1);
    expect(info.productsCount).toBe(1);
    expect(info.latestOrderDate).toBe('2026-12-20T10:00:00.000Z');
    expect(info.fileSizeBytes).toBeGreaterThan(0);

    // Wrong file (not SQLite)
    const textFile = path.join(dir, 'not-a-db.db');
    fs.writeFileSync(textFile, 'hello world', 'utf8');
    expect(() => inspectRestoreBackup(textFile)).toThrowError(/not a valid PrivateProfit SQLite/i);

    // SQLite DB missing required tables
    const emptySqlite = path.join(dir, 'other-app.db');
    const otherDb = new Database(emptySqlite);
    otherDb.exec('CREATE TABLE foo (id TEXT PRIMARY KEY)');
    otherDb.close();
    expect(() => inspectRestoreBackup(emptySqlite)).toThrowError(/missing required tables/i);

    // Newer app version (__drizzle_migrations has a newer migration)
    const newerDbPath = path.join(dir, 'newer-version.db');
    fs.copyFileSync(validDbPath, newerDbPath);
    const newerDb = new Database(newerDbPath);
    newerDb
      .prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
      .run('future-migration-hash', Date.now() + 1_000_000_000);
    newerDb.close();
    expect(() => inspectRestoreBackup(newerDbPath)).toThrowError(/newer version of PrivateProfit/i);
  });

  it('creates a safety copy, replaces the temp live DB, and keeps current DB untouched on failure', async () => {
    const dir = makeTempDir();
    const userDataDir = path.join(dir, 'userData');
    const liveDbPath = path.join(userDataDir, 'privateprofit.db');
    const backupDbPath = path.join(dir, 'backup.db');

    // Prepare backup DB with 2 orders
    initSqliteDatabase(backupDbPath);
    seedMinimalOrder('BACKUP-1', 'Nimali Silva', '2026-12-18T08:00:00.000Z');
    seedMinimalOrder('BACKUP-2', 'Chamara Fernando', '2026-12-19T08:00:00.000Z');
    closeSqliteDatabase();

    // Prepare live DB with 1 order
    initSqliteDatabase(liveDbPath);
    seedMinimalOrder('LIVE-1', 'Original Customer', '2026-12-21T08:00:00.000Z');

    // Invalid restore must fail and leave live DB untouched
    const badFile = path.join(dir, 'bad.db');
    fs.writeFileSync(badFile, 'invalid', 'utf8');
    await expect(restoreFromBackup(badFile, liveDbPath, userDataDir)).rejects.toThrow();
    const liveOrdersBefore = getDb().select().from(orders).all();
    expect(liveOrdersBefore.map((o) => o.orderId)).toEqual(['LIVE-1']);

    // Valid restore creates safety copy and replaces live DB
    const result = await restoreFromBackup(backupDbPath, liveDbPath, userDataDir);
    expect(result.ok).toBe(true);
    expect(fs.existsSync(result.safetyBackupPath)).toBe(true);
    expect(path.basename(result.safetyBackupPath)).toMatch(
      /^privateprofit-before-restore-\d{8}-\d{6}\.db$/,
    );

    // Live DB now has the 2 backup orders
    const restoredOrders = getDb().select().from(orders).all();
    expect(restoredOrders.map((o) => o.orderId).sort()).toEqual(['BACKUP-1', 'BACKUP-2']);

    // Safety copy still has the original LIVE-1 order
    const safetyDb = new Database(result.safetyBackupPath, { readonly: true });
    const safetyRows = safetyDb.prepare('SELECT order_id FROM orders').all() as Array<{
      order_id: string;
    }>;
    safetyDb.close();
    expect(safetyRows.map((r) => r.order_id)).toEqual(['LIVE-1']);
  });
});
