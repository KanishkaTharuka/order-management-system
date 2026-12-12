import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocationModel } from '../models/Location';
import { OrderModel } from '../models/Order';
import { generateImportPreview } from '../services/importService';
import { parseSpreadsheetFile, suggestColumnMapping } from '../services/spreadsheetParser';

const SAMPLE_NUMBERS_PATH = path.resolve(
  __dirname,
  '../../../docs/samples/lead_generation_0_2026-12-09 2.numbers',
);

describe('Spreadsheet Parser & Import Validation (Phase 5)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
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

  it('validates rows, infers Sri Lanka locations from address, and detects existing duplicates', async () => {
    vi.spyOn(LocationModel, 'find').mockReturnValue({
      lean: vi.fn().mockResolvedValue([
        {
          province: 'Western Province',
          district: 'Gampaha',
          city: 'Kadawatha',
          isActive: true,
        },
      ]),
    } as never);

    // Mark first lead_id in sample file as already existing in MongoDB Atlas
    vi.spyOn(OrderModel, 'find').mockReturnValue({
      lean: vi.fn().mockResolvedValue([
        {
          orderId: '7717163008702660871',
          dedupeKey: 'existing-key',
        },
      ]),
    } as never);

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
    expect(firstRow.duplicateReason).toBe('Already exists in MongoDB Atlas');
    expect(firstRow.district).toBe('Gampaha');
    expect(firstRow.city).toBe('Kadawatha');
    expect(firstRow.secondaryPhoneNumber).toBe('+94 71 878 7192');
  });
});
