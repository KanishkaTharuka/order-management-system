import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { FinanceCategoryModel, serializeFinanceCategory } from '../models/FinanceCategory';
import { ensureDefaultFinanceCategories } from '../services/categorySeeder';
import {
  createFinanceCategorySchema,
  updateFinanceCategorySchema,
} from '../validators/financeValidators';

export function createFinanceCategoriesRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/', async (req, res, next) => {
    try {
      await ensureDefaultFinanceCategories();
      const filter: Record<string, unknown> = {};
      if (req.query.type === 'INCOME' || req.query.type === 'EXPENSE') {
        filter.type = req.query.type;
      }
      if (req.query.activeOnly === 'true') {
        filter.isActive = true;
      }

      const categories = await FinanceCategoryModel.find(filter).sort({
        isSystem: -1,
        name: 1,
      });
      res.json(categories.map(serializeFinanceCategory));
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      await ensureDefaultFinanceCategories();
      const parsed = createFinanceCategorySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid category payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const existing = await FinanceCategoryModel.findOne({
        type: parsed.data.type,
        name: parsed.data.name,
      }).collation({ locale: 'en', strength: 2 });

      if (existing) {
        throw new AppError(
          'A category with this name already exists for this type.',
          409,
          'DUPLICATE_CATEGORY',
        );
      }

      const created = await FinanceCategoryModel.create({
        ...parsed.data,
        isSystem: false,
        isActive: true,
      });
      res.status(201).json(serializeFinanceCategory(created));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      if (!Types.ObjectId.isValid(req.params.id)) {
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

      const existing = await FinanceCategoryModel.findById(req.params.id);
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
        const duplicate = await FinanceCategoryModel.findOne({
          _id: { $ne: existing._id },
          type: existing.type,
          name: parsed.data.name,
        }).collation({ locale: 'en', strength: 2 });

        if (duplicate) {
          throw new AppError(
            'A category with this name already exists for this type.',
            409,
            'DUPLICATE_CATEGORY',
          );
        }
      }

      const updated = await FinanceCategoryModel.findByIdAndUpdate(
        existing._id,
        { $set: parsed.data },
        { new: true, runValidators: true },
      );

      res.json(serializeFinanceCategory(updated!));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
