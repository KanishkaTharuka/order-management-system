import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express, { Router } from 'express';
import { z } from 'zod';
import { ORDER_PRIORITIES } from '@privateprofit/shared';
import {
  listImportHistorySqlite,
  listMappingPresetsSqlite,
  upsertMappingPresetSqlite,
} from '../db/repositories/importsRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import { commitImport, generateImportPreview } from '../services/importService';
import { parseSpreadsheetFile, suggestColumnMapping } from '../services/spreadsheetParser';

const stageFileSchema = z.object({
  fileName: z.string().trim().min(1, 'File name is required').max(255),
  contentBase64: z.string().min(1, 'File content is required'),
});

const inspectSchema = z.object({
  filePath: z.string().trim().min(1, 'File path is required'),
  sheetName: z.string().trim().optional(),
});

const mappingSchema = z.record(z.string(), z.string().optional());

const previewCommitSchema = z.object({
  filePath: z.string().trim().min(1, 'File path is required'),
  sheetName: z.string().trim().optional(),
  mapping: mappingSchema,
  defaultProduct: z.string().trim().max(200).optional(),
  defaultProvince: z.string().trim().max(100).optional(),
  defaultDistrict: z.string().trim().max(100).optional(),
  defaultCity: z.string().trim().max(100).optional(),
  defaultPriority: z.enum(ORDER_PRIORITIES).optional().default('MEDIUM'),
});

const presetSchema = z.object({
  name: z.string().trim().min(2, 'Preset name is required').max(80),
  sheetName: z.string().trim().optional(),
  mapping: mappingSchema,
});

export function createImportsRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.post('/stage', express.json({ limit: '20mb' }), (req, res, next) => {
    try {
      const parsed = stageFileSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid file upload payload',
          400,
          'VALIDATION_ERROR',
        );
      }

      const safeBaseName = path
        .basename(parsed.data.fileName)
        .replace(/[^a-zA-Z0-9._\- ]/g, '_');
      const ext = path.extname(safeBaseName).toLowerCase();
      if (!['.numbers', '.xlsx', '.xls', '.csv'].includes(ext)) {
        throw new AppError(
          'Unsupported file type. Choose a .numbers, .xlsx, .xls, or .csv file.',
          400,
          'UNSUPPORTED_FILE_TYPE',
        );
      }

      const stageDir = path.join(os.tmpdir(), 'privateprofit-staged-imports');
      fs.mkdirSync(stageDir, { recursive: true });
      const filePath = path.join(stageDir, `${crypto.randomUUID()}-${safeBaseName}`);
      const buffer = Buffer.from(parsed.data.contentBase64, 'base64');
      fs.writeFileSync(filePath, buffer);

      res.json({ filePath });
    } catch (err) {
      next(err);
    }
  });

  router.post('/inspect', async (req, res, next) => {
    try {
      const parsed = inspectSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid inspect request', 400, 'VALIDATION_ERROR');
      }

      const sheetData = parseSpreadsheetFile(parsed.data.filePath, parsed.data.sheetName);
      const suggestedMapping = suggestColumnMapping(sheetData.headers);
      const presets = listMappingPresetsSqlite();

      res.json({
        filePath: parsed.data.filePath,
        fileName: sheetData.fileName,
        sheets: sheetData.sheets,
        selectedSheet: sheetData.selectedSheet,
        headers: sheetData.headers,
        totalRows: sheetData.rows.length,
        suggestedMapping,
        presets,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/preview', async (req, res, next) => {
    try {
      const parsed = previewCommitSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid preview request', 400, 'VALIDATION_ERROR');
      }

      const preview = await generateImportPreview(parsed.data);
      res.json(preview);
    } catch (err) {
      next(err);
    }
  });

  router.post('/commit', async (req, res, next) => {
    try {
      const parsed = previewCommitSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid commit request', 400, 'VALIDATION_ERROR');
      }

      const result = await commitImport(parsed.data);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/history', (_req, res, next) => {
    try {
      res.json(listImportHistorySqlite(100));
    } catch (err) {
      next(err);
    }
  });

  router.post('/presets', (req, res, next) => {
    try {
      const parsed = presetSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid preset', 400, 'VALIDATION_ERROR');
      }

      const saved = upsertMappingPresetSqlite(parsed.data);
      res.status(201).json(saved);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
