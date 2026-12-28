import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import { ImportColumnMapping, ImportFieldKey } from '@privateprofit/shared';
import { AppError } from '../middleware/errorHandler';

const SUPPORTED_EXTENSIONS = new Set(['.xlsx', '.xls', '.csv', '.numbers']);

export interface ParsedSheetData {
  fileName: string;
  sheets: string[];
  selectedSheet: string;
  headers: string[];
  rows: Record<string, string>[];
}

export function parseSpreadsheetFile(
  filePath: string,
  requestedSheet?: string,
): ParsedSheetData {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new AppError('Selected file could not be found on disk.', 400, 'FILE_NOT_FOUND');
  }

  const ext = path.extname(filePath).toLowerCase();
  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    throw new AppError(
      `Unsupported file extension "${ext}". Supported formats: .xlsx, .xls, .csv, .numbers`,
      400,
      'UNSUPPORTED_FILE_FORMAT',
    );
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.readFile(filePath, {
      raw: false,
      cellDates: false,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to parse spreadsheet';
    throw new AppError(`Failed to read spreadsheet file: ${msg}`, 400, 'INVALID_SPREADSHEET');
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new AppError('The selected file contains no worksheets.', 400, 'EMPTY_WORKBOOK');
  }

  const selectedSheet =
    requestedSheet && workbook.SheetNames.includes(requestedSheet)
      ? requestedSheet
      : workbook.SheetNames[0];

  if (requestedSheet && !workbook.SheetNames.includes(requestedSheet)) {
    throw new AppError(
      `Worksheet "${requestedSheet}" does not exist in this file.`,
      400,
      'INVALID_WORKSHEET',
    );
  }

  const worksheet = workbook.Sheets[selectedSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: '',
    blankrows: true,
  });

  if (matrix.length === 0) {
    return {
      fileName: path.basename(filePath),
      sheets: workbook.SheetNames,
      selectedSheet,
      headers: [],
      rows: [],
    };
  }

  const rawHeaders = (matrix[0] ?? []).map((cell) => String(cell ?? '').trim());
  const headers = rawHeaders.filter((h) => h.length > 0);

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const rowArr = matrix[i] ?? [];
    const rowObj: Record<string, string> = {};
    for (let col = 0; col < rawHeaders.length; col++) {
      const header = rawHeaders[col];
      if (!header) continue;
      rowObj[header] = String(rowArr[col] ?? '').trim();
    }
    rows.push(rowObj);
  }

  return {
    fileName: path.basename(filePath),
    sheets: workbook.SheetNames,
    selectedSheet,
    headers,
    rows,
  };
}

const HEADER_SYNONYMS: Record<ImportFieldKey, string[]> = {
  orderId: ['lead_id', 'order_id', 'order id', 'order number', 'order no', 'id'],
  customerName: ['name', 'customer name', 'customer_name', 'full name', 'full_name', 'buyer name'],
  phoneNumber: ['phone number', 'phone_number', 'phone', 'mobile', 'customer first phone no', 'contact'],
  secondaryPhoneNumber: [
    'work phone number',
    'work_phone_number',
    'secondary phone',
    'customer second phone no',
    'alt phone',
  ],
  address: ['address', 'delivery address', 'shipping address', 'street'],
  province: ['province', 'state', 'region'],
  district: ['district'],
  city: ['city', 'town', 'city/town'],
  product: ['product', 'item', 'order description', 'campaign_name', 'adgroup_name', 'form_name'],
  quantity: ['quantity', 'qty', 'count'],
  orderAmount: ['order amount', 'amount', 'cod amount', 'price', 'total'],
  notes: ['notes', 'remarks', 'comment', 'ai-generated overview'],
};

export function suggestColumnMapping(headers: string[]): ImportColumnMapping {
  const mapping: ImportColumnMapping = {};
  const lowerMap = new Map<string, string>();
  for (const h of headers) {
    lowerMap.set(h.toLowerCase().trim(), h);
  }

  (Object.keys(HEADER_SYNONYMS) as ImportFieldKey[]).forEach((field) => {
    for (const candidate of HEADER_SYNONYMS[field]) {
      const match = lowerMap.get(candidate);
      if (match) {
        mapping[field] = match;
        break;
      }
    }
  });

  return mapping;
}
