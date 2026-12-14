import { Router } from 'express';
import { Types } from 'mongoose';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { OrderModel } from '../models/Order';
import { ProductModel, serializeProduct } from '../models/Product';
import { createProductSchema, updateProductSchema } from '../validators/productValidators';

export function createProductsRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/', async (_req, res, next) => {
    try {
      const products = await ProductModel.find().sort({ name: 1 });
      res.json(products.map(serializeProduct));
    } catch (err) {
      next(err);
    }
  });

  router.get('/unmatched-order-names', async (_req, res, next) => {
    try {
      const [products, orderAgg] = await Promise.all([
        ProductModel.find({}, { name: 1 }).lean(),
        OrderModel.aggregate<{ _id: string; orderCount: number }>([
          { $group: { _id: '$product', orderCount: { $sum: 1 } } },
        ]),
      ]);

      const knownNames = new Set(products.map((p) => p.name.trim().toLowerCase()));
      const merged = new Map<string, { name: string; orderCount: number }>();

      for (const row of orderAgg) {
        const trimmed = (row._id ?? '').trim();
        if (!trimmed) continue;
        const lower = trimmed.toLowerCase();
        if (knownNames.has(lower)) continue;
        const existing = merged.get(lower);
        if (existing) {
          existing.orderCount += row.orderCount;
        } else {
          merged.set(lower, { name: trimmed, orderCount: row.orderCount });
        }
      }

      const result = Array.from(merged.values()).sort(
        (a, b) => b.orderCount - a.orderCount || a.name.localeCompare(b.name),
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createProductSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid product payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const existing = await ProductModel.findOne({
        name: parsed.data.name,
      }).collation({ locale: 'en', strength: 2 });

      if (existing) {
        throw new AppError('A product with this name already exists.', 409, 'DUPLICATE_PRODUCT');
      }

      const created = await ProductModel.create(parsed.data);
      res.status(201).json(serializeProduct(created));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      if (!Types.ObjectId.isValid(req.params.id)) {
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
        const duplicate = await ProductModel.findOne({
          _id: { $ne: req.params.id },
          name: parsed.data.name,
        }).collation({ locale: 'en', strength: 2 });

        if (duplicate) {
          throw new AppError('A product with this name already exists.', 409, 'DUPLICATE_PRODUCT');
        }
      }

      const updated = await ProductModel.findByIdAndUpdate(
        req.params.id,
        { $set: parsed.data },
        { new: true, runValidators: true },
      );

      if (!updated) {
        throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
      }

      res.json(serializeProduct(updated));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
