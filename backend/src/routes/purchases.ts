import { Router } from 'express';
import { isValidUuid } from '../db/repositories/ordersRepo';
import {
  createStockPurchaseSqlite,
  listStockPurchasesSqlite,
  updateStockPurchaseSqlite,
} from '../db/repositories/purchasesRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import {
  createStockPurchaseSchema,
  stockPurchaseListQuerySchema,
  updateStockPurchaseSchema,
} from '../validators/stockPurchaseValidators';

export function createPurchasesRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/', (req, res, next) => {
    try {
      const parsed = stockPurchaseListQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid purchase query.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const { supplierId, productId } = parsed.data;
      if (supplierId && !isValidUuid(supplierId)) {
        throw new AppError('Invalid supplier filter.', 400, 'VALIDATION_ERROR');
      }
      if (productId && !isValidUuid(productId)) {
        throw new AppError('Invalid product filter.', 400, 'VALIDATION_ERROR');
      }

      res.json(listStockPurchasesSqlite(parsed.data));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', (req, res, next) => {
    try {
      const parsed = createStockPurchaseSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid stock purchase payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const created = createStockPurchaseSqlite(parsed.data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
        throw new AppError('Invalid purchase identifier.', 400, 'INVALID_ID');
      }

      const parsed = updateStockPurchaseSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid purchase update payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const updated = updateStockPurchaseSqlite(req.params.id, parsed.data);
      if (!updated) {
        throw new AppError('Stock purchase not found.', 404, 'PURCHASE_NOT_FOUND');
      }

      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
