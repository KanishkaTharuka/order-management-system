import express, { Router } from 'express';
import { z } from 'zod';
import { BackendEnv } from '../config/env';
import {
  deleteProfileLogoSqlite,
  getProfileSqlite,
  updateProfileSqlite,
  uploadProfileLogoSqlite,
} from '../db/repositories/profileRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';

const updateProfileSchema = z.object({
  companyName: z.string().trim().min(1, 'Company name is required.').max(120),
  wizardCompleted: z.boolean().optional(),
});

const uploadLogoSchema = z.object({
  dataUrl: z.string().min(1, 'Logo data URL is required.'),
});

export function createProfileRouter(env: BackendEnv): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/', (_req, res) => {
    res.json(getProfileSqlite(env));
  });

  router.put('/', (req, res, next) => {
    try {
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        const message = parsed.error.issues.map((i) => i.message).join('; ');
        throw new AppError(message, 400, 'VALIDATION_ERROR');
      }
      const updated = updateProfileSqlite(env, parsed.data);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/logo', express.json({ limit: '4mb' }), (req, res, next) => {
    try {
      const parsed = uploadLogoSchema.safeParse(req.body);
      if (!parsed.success) {
        const message = parsed.error.issues.map((i) => i.message).join('; ');
        throw new AppError(message, 400, 'VALIDATION_ERROR');
      }
      const updated = uploadProfileLogoSqlite(env, parsed.data.dataUrl);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/logo', (_req, res, next) => {
    try {
      const updated = deleteProfileLogoSqlite(env);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
