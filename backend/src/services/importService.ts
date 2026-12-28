import crypto from 'crypto';
import {
  ImportColumnMapping,
  ImportCommitResponse,
  ImportPreviewResponse,
  ImportPreviewRow,
  OrderPriority,
} from '@privateprofit/shared';
import {
  commitImportBatchSqlite,
  listActiveLocationsSqlite,
  listExistingOrderDedupeInfoSqlite,
} from '../db/repositories/importsRepo';
import { parseSpreadsheetFile } from './spreadsheetParser';

export interface ImportOptionsInput {
  filePath: string;
  sheetName?: string;
  mapping: ImportColumnMapping;
  defaultProduct?: string;
  defaultProvince?: string;
  defaultDistrict?: string;
  defaultCity?: string;
  defaultPriority?: OrderPriority;
}

function normalizePhoneForDedupe(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

function buildDedupeKey(orderId: string, phoneNumber: string, product: string): string {
  const normalized = `${orderId.trim().toLowerCase()}|${normalizePhoneForDedupe(phoneNumber)}|${product.trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32);
}

function getMappedValue(row: Record<string, string>, columnName?: string): string {
  if (!columnName) return '';
  return (row[columnName] ?? '').trim();
}

export async function generateImportPreview(
  opts: ImportOptionsInput,
): Promise<ImportPreviewResponse> {
  const parsed = parseSpreadsheetFile(opts.filePath, opts.sheetName);

  const activeLocations = listActiveLocationsSqlite();

  const existingOrders = listExistingOrderDedupeInfoSqlite();
  const existingOrderIds = new Set(existingOrders.map((o) => o.orderId.trim().toLowerCase()));
  const existingDedupeKeys = new Set(existingOrders.map((o) => o.dedupeKey));

  const seenOrderIdsInFile = new Set<string>();
  const seenDedupeInFile = new Set<string>();

  let emptyRowsSkipped = 0;
  const previewRows: ImportPreviewRow[] = [];

  for (let idx = 0; idx < parsed.rows.length; idx++) {
    const rawRow = parsed.rows[idx];
    const rowNumber = idx + 2; // 1-based spreadsheet row including header

    const allBlank = Object.values(rawRow).every((v) => v.trim().length === 0);
    if (allBlank) {
      emptyRowsSkipped += 1;
      continue;
    }

    const errors: string[] = [];

    const orderId = getMappedValue(rawRow, opts.mapping.orderId);
    const customerName = getMappedValue(rawRow, opts.mapping.customerName);
    const phoneNumber = getMappedValue(rawRow, opts.mapping.phoneNumber);
    const secondaryPhoneNumber = getMappedValue(rawRow, opts.mapping.secondaryPhoneNumber);
    const address = getMappedValue(rawRow, opts.mapping.address);
    let province = getMappedValue(rawRow, opts.mapping.province) || opts.defaultProvince || '';
    let district = getMappedValue(rawRow, opts.mapping.district) || opts.defaultDistrict || '';
    let city = getMappedValue(rawRow, opts.mapping.city) || opts.defaultCity || '';
    const product =
      getMappedValue(rawRow, opts.mapping.product) ||
      opts.defaultProduct?.trim() ||
      'TikTok Lead Order';
    const rawQty = getMappedValue(rawRow, opts.mapping.quantity);
    const rawAmount = getMappedValue(rawRow, opts.mapping.orderAmount);
    const notes = getMappedValue(rawRow, opts.mapping.notes);

    // Smart location inference from Address against registered Sri Lanka locations
    if ((!district || !city) && address) {
      const lowerAddr = address.toLowerCase();
      const matchedLoc = activeLocations.find(
        (loc) =>
          loc.city.length >= 4 &&
          new RegExp(`\\b${loc.city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').toLowerCase()}\\b`).test(
            lowerAddr,
          ),
      );
      if (matchedLoc) {
        province = province || matchedLoc.province;
        district = district || matchedLoc.district;
        city = city || matchedLoc.city;
      }
    }

    province = province || 'Unassigned';
    district = district || 'Unassigned';
    city = city || 'Unassigned';

    if (!orderId) errors.push('Missing Order / Lead ID');
    if (!customerName || customerName.length < 2) errors.push('Missing customer name');
    if (!phoneNumber || !/^[0-9+\-\s]{7,20}$/.test(phoneNumber)) {
      errors.push('Missing or invalid phone number');
    }
    if (!address || address.length < 3) errors.push('Missing delivery address');

    let quantity = 1;
    if (rawQty) {
      const parsedQty = Number(rawQty);
      if (!Number.isInteger(parsedQty) || parsedQty < 1) {
        errors.push(`Invalid quantity "${rawQty}"`);
      } else {
        quantity = parsedQty;
      }
    }

    let orderAmount = 0;
    if (rawAmount) {
      const cleanedAmount = rawAmount.replace(/[,\s]/g, '');
      const parsedAmount = Number(cleanedAmount);
      if (Number.isNaN(parsedAmount) || parsedAmount < 0) {
        errors.push(`Invalid order amount "${rawAmount}"`);
      } else {
        orderAmount = parsedAmount;
      }
    }

    const dedupeKey = buildDedupeKey(orderId || `row-${rowNumber}`, phoneNumber, product);

    let status: ImportPreviewRow['status'] = 'VALID';
    let duplicateReason: string | undefined;

    if (errors.length > 0) {
      status = 'INVALID';
    } else {
      const lowerOrderId = orderId.toLowerCase();
      if (existingOrderIds.has(lowerOrderId) || existingDedupeKeys.has(dedupeKey)) {
        status = 'DUPLICATE';
        duplicateReason = 'Already exists in database';
      } else if (seenOrderIdsInFile.has(lowerOrderId) || seenDedupeInFile.has(dedupeKey)) {
        status = 'DUPLICATE';
        duplicateReason = 'Duplicate row within this file';
      } else {
        seenOrderIdsInFile.add(lowerOrderId);
        seenDedupeInFile.add(dedupeKey);
      }
    }

    previewRows.push({
      rowNumber,
      status,
      errors,
      duplicateReason,
      orderId,
      customerName,
      phoneNumber,
      secondaryPhoneNumber: secondaryPhoneNumber || undefined,
      address,
      province,
      district,
      city,
      product,
      quantity,
      orderAmount,
      notes,
      dedupeKey,
    });
  }

  return {
    fileName: parsed.fileName,
    sheetName: parsed.selectedSheet,
    totalRows: previewRows.length,
    emptyRowsSkipped,
    validCount: previewRows.filter((r) => r.status === 'VALID').length,
    invalidCount: previewRows.filter((r) => r.status === 'INVALID').length,
    duplicateCount: previewRows.filter((r) => r.status === 'DUPLICATE').length,
    rows: previewRows,
  };
}

export async function commitImport(
  opts: ImportOptionsInput,
): Promise<ImportCommitResponse> {
  const preview = await generateImportPreview(opts);

  const validRows = preview.rows.filter((r) => r.status === 'VALID');
  const invalidRows = preview.rows.filter((r) => r.status === 'INVALID');
  const duplicateRows = preview.rows.filter((r) => r.status === 'DUPLICATE');

  const batchStatus: 'COMPLETED' | 'PARTIAL' | 'FAILED' =
    validRows.length === 0
      ? 'FAILED'
      : invalidRows.length > 0 || duplicateRows.length > 0
        ? 'PARTIAL'
        : 'COMPLETED';

  const batch = commitImportBatchSqlite({
    sourceFilename: preview.fileName,
    sheetName: preview.sheetName,
    mapping: opts.mapping,
    totalRows: preview.totalRows,
    validRows,
    invalidRows,
    duplicateRows,
    skippedCount: preview.emptyRowsSkipped,
    status: batchStatus,
    defaultPriority: opts.defaultPriority ?? 'MEDIUM',
  });

  return {
    batch,
    importedCount: validRows.length,
    skippedInvalidCount: invalidRows.length,
    skippedDuplicateCount: duplicateRows.length,
  };
}
