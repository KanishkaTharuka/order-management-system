import { Router } from 'express';
import { FinanceEntryType } from '@privateprofit/shared';
import {
  createFinanceCategorySqlite,
  ensureFinanceCategoriesSqlite,
  findFinanceCategoryByNameNocaseSqlite,
  getFinanceCategoryByIdSqlite,
  listFinanceCategoriesSqlite,
  updateFinanceCategorySqlite,
} from '../db/repositories/financeRepo';
import { isValidUuid } from '../db/repositories/ordersRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import {
  createFinanceCategorySchema,
  updateFinanceCategorySchema,
} from '../validators/financeValidators';

export function createFinanceCategoriesRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/', (req, res, next) => {
    try {
      const type =
        req.query.type === 'INCOME' || req.query.type === 'EXPENSE'
          ? (req.query.type as FinanceEntryType)
          : undefined;
      const activeOnly = req.query.activeOnly === 'true';

      res.json(listFinanceCategoriesSqlite({ type, activeOnly }));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', (req, res, next) => {
    try {
      ensureFinanceCategoriesSqlite();
      const parsed = createFinanceCategorySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid category payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const existing = findFinanceCategoryByNameNocaseSqlite(
        parsed.data.type,
        parsed.data.name,
      );
      if (existing) {
        throw new AppError(
          'A category with this name already exists for this type.',
          409,
          'DUPLICATE_CATEGORY',
        );
      }

      const created = createFinanceCategorySqlite(parsed.data);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
        throw new AppError('Invalid category identifier.', 400, 'INVALID_ID');
      }

      const parsed = updateFinanceCategorySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid category update payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const existing = getFinanceCategoryByIdSqlite(req.params.id);
      if (!existing) {
        throw new AppError('Category not found.', 404, 'CATEGORY_NOT_FOUND');
      }

      if (existing.isSystem) {
        if (
          (parsed.data.name !== undefined &&
            parsed.data.name.toLowerCase() !== existing.name.toLowerCase()) ||
          parsed.data.isActive === false
        ) {
          throw new AppError(
            'System categories cannot be renamed or archived.',
            403,
            'SYSTEM_CATEGORY_LOCKED',
          );
        }
      }

      if (parsed.data.name !== undefined) {
        const duplicate = findFinanceCategoryByNameNocaseSqlite(
          existing.type as FinanceEntryType,
          parsed.data.name,
          { excludeId: existing.id },
        );
        if (duplicate) {
          throw new AppError(
            'A category with this name already exists for this type.',
            409,
            'DUPLICATE_CATEGORY',
          );
        }
      }

      const updated = updateFinanceCategorySqlite(existing.id, parsed.data);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
