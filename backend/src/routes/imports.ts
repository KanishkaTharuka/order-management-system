import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express, { Router } from 'express';
import { z } from 'zod';
import { ORDER_PRIORITIES } from '@toms/shared';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { ImportBatchModel } from '../models/ImportBatch';
import { MappingPresetModel } from '../models/MappingPreset';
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
  router.use(requireDatabase);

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

      const stageDir = path.join(os.tmpdir(), 'toms-staged-imports');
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
      const presets = await MappingPresetModel.find().sort({ updatedAt: -1 }).lean();

      res.json({
        filePath: parsed.data.filePath,
        fileName: sheetData.fileName,
        sheets: sheetData.sheets,
        selectedSheet: sheetData.selectedSheet,
        headers: sheetData.headers,
        totalRows: sheetData.rows.length,
        suggestedMapping,
        presets: presets.map((p) => ({
          id: p._id.toString(),
          name: p.name,
          sheetName: p.sheetName,
          mapping: p.mapping,
        })),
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

  router.get('/history', async (_req, res, next) => {
    try {
      const batches = await ImportBatchModel.find().sort({ importedAt: -1 }).limit(100).lean();
      res.json(
        batches.map((b) => ({
          id: b._id.toString(),
          importedAt: b.importedAt.toISOString(),
          sourceFilename: b.sourceFilename,
          sheetName: b.sheetName,
          totalRows: b.totalRows,
          importedCount: b.importedCount,
          failedCount: b.failedCount,
          duplicateCount: b.duplicateCount,
          status: b.status,
        })),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post('/presets', async (req, res, next) => {
    try {
      const parsed = presetSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid preset', 400, 'VALIDATION_ERROR');
      }

      const saved = await MappingPresetModel.findOneAndUpdate(
        { name: parsed.data.name },
        {
          $set: {
            sheetName: parsed.data.sheetName,
            mapping: parsed.data.mapping,
          },
        },
        { new: true, upsert: true, runValidators: true },
      );

      res.status(201).json({
        id: saved._id.toString(),
        name: saved.name,
        sheetName: saved.sheetName,
        mapping: saved.mapping,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
