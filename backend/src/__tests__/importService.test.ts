import crypto from 'crypto';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closeSqliteDatabase, getDb, initSqliteDatabase } from '../db/client';
import { locations, orders } from '../db/schema';
import { commitImport, generateImportPreview } from '../services/importService';
import { parseSpreadsheetFile, suggestColumnMapping } from '../services/spreadsheetParser';

const SAMPLE_NUMBERS_PATH = path.resolve(
  __dirname,
  '../../../docs/samples/lead_generation_0_2026-12-09 2.numbers',
);

describe('Spreadsheet Parser & Import Validation (SQLite)', () => {
  beforeEach(() => {
    initSqliteDatabase(':memory:');
  });

  afterEach(() => {
    closeSqliteDatabase();
  });

  it('parses the real TikTok lead_generation .numbers sample file and suggests column mappings', () => {
    const parsed = parseSpreadsheetFile(SAMPLE_NUMBERS_PATH);
    expect(parsed.sheets).toContain('lead_generation');
    expect(parsed.selectedSheet).toBe('lead_generation');
    expect(parsed.headers).toContain('lead_id');
    expect(parsed.headers).toContain('Name');
    expect(parsed.headers).toContain('Phone number');
    expect(parsed.headers).toContain('Work phone number');
    expect(parsed.headers).toContain('Address');
    expect(parsed.rows.length).toBe(24);

    const suggested = suggestColumnMapping(parsed.headers);
    expect(suggested.orderId).toBe('lead_id');
    expect(suggested.customerName).toBe('Name');
    expect(suggested.phoneNumber).toBe('Phone number');
    expect(suggested.secondaryPhoneNumber).toBe('Work phone number');
    expect(suggested.address).toBe('Address');
  });

  it('validates rows, infers Sri Lanka locations from address, detects duplicates, and commits to SQLite', async () => {
    const db = getDb();
    db.insert(locations)
      .values({
        id: crypto.randomUUID(),
        province: 'Western Province',
        district: 'Gampaha',
        city: 'Kadawatha',
        isActive: true,
      })
      .run();

    db.insert(orders)
      .values({
        id: crypto.randomUUID(),
        orderId: '7717163008702660871',
        dedupeKey: 'existing-key',
        customerName: 'Existing',
        phoneNumber: '0770000000',
        address: 'Existing address',
        province: 'Western Province',
        district: 'Gampaha',
        city: 'Kadawatha',
        product: 'TikTok Campaign Product',
        quantity: 1,
        orderAmountCents: 0,
      })
      .run();

    const parsed = parseSpreadsheetFile(SAMPLE_NUMBERS_PATH);
    const mapping = suggestColumnMapping(parsed.headers);

    const preview = await generateImportPreview({
      filePath: SAMPLE_NUMBERS_PATH,
      sheetName: 'lead_generation',
      mapping,
      defaultProduct: 'TikTok Campaign Product',
    });

    expect(preview.totalRows).toBe(24);
    expect(preview.duplicateCount).toBeGreaterThanOrEqual(1);

    const firstRow = preview.rows[0];
    expect(firstRow.orderId).toBe('7717163008702660871');
    expect(firstRow.status).toBe('DUPLICATE');
    expect(firstRow.duplicateReason).toBe('Already exists in database');
    expect(firstRow.district).toBe('Gampaha');
    expect(firstRow.city).toBe('Kadawatha');
    expect(firstRow.secondaryPhoneNumber).toBe('+94 71 878 7192');

    const commitRes = await commitImport({
      filePath: SAMPLE_NUMBERS_PATH,
      sheetName: 'lead_generation',
      mapping,
      defaultProduct: 'TikTok Campaign Product',
    });

    expect(commitRes.importedCount).toBe(preview.validCount);
    expect(commitRes.skippedDuplicateCount).toBe(preview.duplicateCount);
  });
});
