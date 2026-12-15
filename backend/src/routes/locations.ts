import { Router } from 'express';
import {
  createLocationSqlite,
  findLocationByDistrictCitySqlite,
  listLocationsSqlite,
  updateLocationActiveSqlite,
} from '../db/repositories/locationsRepo';
import { isValidUuid } from '../db/repositories/ordersRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import { createLocationSchema, updateLocationSchema } from '../validators/orderValidators';

export function createLocationsRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/', (_req, res, next) => {
    try {
      res.json(listLocationsSqlite());
    } catch (err) {
      next(err);
    }
  });

  router.post('/', (req, res, next) => {
    try {
      const parsed = createLocationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid location',
          400,
          'VALIDATION_ERROR',
        );
      }

      const existing = findLocationByDistrictCitySqlite(
        parsed.data.district,
        parsed.data.city,
      );
      if (existing) {
        throw new AppError(
          'This District + City combination already exists.',
          409,
          'DUPLICATE_LOCATION',
        );
      }

      const created = createLocationSqlite(parsed.data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
        throw new AppError('Invalid location identifier.', 400, 'INVALID_ID');
      }

      const parsed = updateLocationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError('Invalid location update payload.', 400, 'VALIDATION_ERROR');
      }

      const updated = updateLocationActiveSqlite(req.params.id, parsed.data.isActive);
      if (!updated) {
        throw new AppError('Location not found.', 404, 'LOCATION_NOT_FOUND');
      }

      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
