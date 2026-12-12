import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { LocationModel, serializeLocation } from '../models/Location';
import { seedLocationsIfEmpty } from '../services/locationSeeder';
import { createLocationSchema, updateLocationSchema } from '../validators/orderValidators';

export function createLocationsRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/', async (_req, res, next) => {
    try {
      await seedLocationsIfEmpty();
      const locations = await LocationModel.find().sort({
        province: 1,
        district: 1,
        city: 1,
      });
      res.json(locations.map(serializeLocation));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createLocationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid location', 400, 'VALIDATION_ERROR');
      }

      const existing = await LocationModel.findOne({
        district: parsed.data.district,
        city: parsed.data.city,
      }).collation({ locale: 'en', strength: 2 });

      if (existing) {
        throw new AppError('This District + City combination already exists.', 409, 'DUPLICATE_LOCATION');
      }

      const created = await LocationModel.create({
        ...parsed.data,
        isActive: true,
      });
      res.status(201).json(serializeLocation(created));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      if (!Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid location identifier.', 400, 'INVALID_ID');
      }

      const parsed = updateLocationSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError('Invalid location update payload.', 400, 'VALIDATION_ERROR');
      }

      const updated = await LocationModel.findByIdAndUpdate(
        req.params.id,
        { $set: { isActive: parsed.data.isActive } },
        { new: true, runValidators: true },
      );

      if (!updated) {
        throw new AppError('Location not found.', 404, 'LOCATION_NOT_FOUND');
      }

      res.json(serializeLocation(updated));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
