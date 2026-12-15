import { Router } from 'express';
import { isValidUuid } from '../db/repositories/ordersRepo';
import {
  createProductSqlite,
  findProductByNameNocaseSqlite,
  listProductsSqlite,
  listUnmatchedOrderNamesSqlite,
  updateProductSqlite,
} from '../db/repositories/productsRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import { createProductSchema, updateProductSchema } from '../validators/productValidators';

export function createProductsRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/', (_req, res, next) => {
    try {
      res.json(listProductsSqlite());
    } catch (err) {
      next(err);
    }
  });

  router.get('/unmatched-order-names', (_req, res, next) => {
    try {
      res.json(listUnmatchedOrderNamesSqlite());
    } catch (err) {
      next(err);
    }
  });

  router.post('/', (req, res, next) => {
    try {
      const parsed = createProductSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid product payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const existing = findProductByNameNocaseSqlite(parsed.data.name);
      if (existing) {
        throw new AppError('A product with this name already exists.', 409, 'DUPLICATE_PRODUCT');
      }

      const created = createProductSqlite(parsed.data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
        throw new AppError('Invalid product identifier.', 400, 'INVALID_ID');
      }

      const parsed = updateProductSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid product update payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      if (parsed.data.name !== undefined) {
        const duplicate = findProductByNameNocaseSqlite(parsed.data.name, req.params.id);
        if (duplicate) {
          throw new AppError('A product with this name already exists.', 409, 'DUPLICATE_PRODUCT');
        }
      }

      const updated = updateProductSqlite(req.params.id, parsed.data);
      if (!updated) {
        throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
      }

      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
