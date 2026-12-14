import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { SupplierModel, serializeSupplier } from '../models/Supplier';
import { createSupplierSchema, updateSupplierSchema } from '../validators/supplierValidators';

export function createSuppliersRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/', async (req, res, next) => {
    try {
      const filter: Record<string, unknown> = {};
      if (req.query.activeOnly === 'true') {
        filter.isActive = true;
      }
      const suppliers = await SupplierModel.find(filter).sort({ isActive: -1, name: 1 });
      res.json(suppliers.map(serializeSupplier));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createSupplierSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid supplier payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const existing = await SupplierModel.findOne({
        name: parsed.data.name,
      }).collation({ locale: 'en', strength: 2 });

      if (existing) {
        throw new AppError('A supplier with this name already exists.', 409, 'DUPLICATE_SUPPLIER');
      }

      const created = await SupplierModel.create({
        ...parsed.data,
        isActive: true,
      });
      res.status(201).json(serializeSupplier(created));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      if (!Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid supplier identifier.', 400, 'INVALID_ID');
      }

      const parsed = updateSupplierSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid supplier update payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      if (parsed.data.name !== undefined) {
        const duplicate = await SupplierModel.findOne({
          _id: { $ne: req.params.id },
          name: parsed.data.name,
        }).collation({ locale: 'en', strength: 2 });

        if (duplicate) {
          throw new AppError('A supplier with this name already exists.', 409, 'DUPLICATE_SUPPLIER');
        }
      }

      const updated = await SupplierModel.findByIdAndUpdate(
        req.params.id,
        { $set: parsed.data },
        { new: true, runValidators: true },
      );

      if (!updated) {
        throw new AppError('Supplier not found.', 404, 'SUPPLIER_NOT_FOUND');
      }

      res.json(serializeSupplier(updated));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
