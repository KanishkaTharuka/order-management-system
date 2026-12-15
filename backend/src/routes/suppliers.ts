import { Router } from 'express';
import { isValidUuid } from '../db/repositories/ordersRepo';
import {
  createSupplierSqlite,
  findSupplierByNameNocaseSqlite,
  listSuppliersSqlite,
  updateSupplierSqlite,
} from '../db/repositories/suppliersRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import { createSupplierSchema, updateSupplierSchema } from '../validators/supplierValidators';

export function createSuppliersRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/', (req, res, next) => {
    try {
      const activeOnly = req.query.activeOnly === 'true';
      res.json(listSuppliersSqlite(activeOnly));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', (req, res, next) => {
    try {
      const parsed = createSupplierSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid supplier payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const existing = findSupplierByNameNocaseSqlite(parsed.data.name);
      if (existing) {
        throw new AppError('A supplier with this name already exists.', 409, 'DUPLICATE_SUPPLIER');
      }

      const created = createSupplierSqlite(parsed.data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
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
        const duplicate = findSupplierByNameNocaseSqlite(parsed.data.name, req.params.id);
        if (duplicate) {
          throw new AppError('A supplier with this name already exists.', 409, 'DUPLICATE_SUPPLIER');
        }
      }

      const updated = updateSupplierSqlite(req.params.id, parsed.data);
      if (!updated) {
        throw new AppError('Supplier not found.', 404, 'SUPPLIER_NOT_FOUND');
      }

      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
