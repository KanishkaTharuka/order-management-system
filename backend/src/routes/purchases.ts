import { Router } from 'express';
import mongoose, { SortOrder, Types } from 'mongoose';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { ProductModel } from '../models/Product';
import { StockPurchaseDocument, StockPurchaseModel, serializeStockPurchase } from '../models/StockPurchase';
import { SupplierModel } from '../models/Supplier';
import {
  createStockPurchaseSchema,
  stockPurchaseListQuerySchema,
  updateStockPurchaseSchema,
} from '../validators/stockPurchaseValidators';

function getTodayColomboDateString(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
}

function parsePurchaseDate(value?: string): Date {
  const raw = value?.trim() || getTodayColomboDateString();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T00:00:00.000+05:30`);
  }
  return new Date(raw);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function createPurchasesRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/', async (req, res, next) => {
    try {
      const parsed = stockPurchaseListQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid purchase query.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const { search, supplierId, productId, dateFrom, dateTo, sortBy, page, limit } = parsed.data;
      const filter: Record<string, unknown> = {};

      if (supplierId) {
        if (!Types.ObjectId.isValid(supplierId)) {
          throw new AppError('Invalid supplier filter.', 400, 'VALIDATION_ERROR');
        }
        filter.supplierId = new Types.ObjectId(supplierId);
      }

      if (productId) {
        if (!Types.ObjectId.isValid(productId)) {
          throw new AppError('Invalid product filter.', 400, 'VALIDATION_ERROR');
        }
        filter.productId = new Types.ObjectId(productId);
      }

      if (dateFrom || dateTo) {
        const range: Record<string, Date> = {};
        if (dateFrom) {
          range.$gte = new Date(`${dateFrom}T00:00:00.000+05:30`);
        }
        if (dateTo) {
          range.$lte = new Date(`${dateTo}T23:59:59.999+05:30`);
        }
        filter.purchaseDate = range;
      }

      if (search) {
        const rx = new RegExp(escapeRegex(search), 'i');
        filter.$or = [{ productName: rx }, { supplierName: rx }, { notes: rx }];
      }

      const sortMap: Record<typeof sortBy, Record<string, SortOrder>> = {
        NEWEST: { purchaseDate: -1, createdAt: -1 },
        OLDEST: { purchaseDate: 1, createdAt: 1 },
        HIGHEST_TOTAL: { totalCostCents: -1, purchaseDate: -1 },
      };

      const skip = (page - 1) * limit;
      const [items, total] = await Promise.all([
        StockPurchaseModel.find(filter).sort(sortMap[sortBy]).skip(skip).limit(limit),
        StockPurchaseModel.countDocuments(filter),
      ]);

      res.json({
        items: items.map(serializeStockPurchase),
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    const session = await mongoose.startSession();
    try {
      const parsed = createStockPurchaseSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid stock purchase payload.',
          400,
          'VALIDATION_ERROR',
        );
      }

      const {
        productId,
        supplierId,
        quantity,
        unitPriceCents,
        transportCostCents,
        purchaseDate,
        paymentStatus,
        notes,
      } = parsed.data;

      let createdPurchase!: StockPurchaseDocument;

      await session.withTransaction(async () => {
        const product = await ProductModel.findById(productId).session(session);
        if (!product) {
          throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
        }

        const supplier = await SupplierModel.findById(supplierId).session(session);
        if (!supplier) {
          throw new AppError('Supplier not found.', 404, 'SUPPLIER_NOT_FOUND');
        }
        if (!supplier.isActive) {
          throw new AppError(
            'Archived suppliers cannot be selected for new purchases.',
            400,
            'ARCHIVED_SUPPLIER',
          );
        }

        const totalCostCents = quantity * unitPriceCents + transportCostCents;
        const newCostPriceCents = Math.round(unitPriceCents + transportCostCents / quantity);

        const [doc] = await StockPurchaseModel.create(
          [
            {
              productId: product._id,
              productName: product.name,
              supplierId: supplier._id,
              supplierName: supplier.name,
              quantity,
              unitPriceCents,
              transportCostCents,
              totalCostCents,
              purchaseDate: parsePurchaseDate(purchaseDate),
              paymentStatus,
              notes: notes ?? '',
            },
          ],
          { session },
        );

        await ProductModel.findByIdAndUpdate(
          product._id,
          {
            $inc: { stockQuantity: quantity },
            $set: { costPriceCents: newCostPriceCents },
          },
          { session },
        );

        createdPurchase = doc;
      });

      res.status(201).json(serializeStockPurchase(createdPurchase));
    } catch (err) {
      next(err);
    } finally {
      await session.endSession();
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      if (!Types.ObjectId.isValid(req.params.id)) {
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

      const updated = await StockPurchaseModel.findByIdAndUpdate(
        req.params.id,
        { $set: parsed.data },
        { new: true, runValidators: true },
      );

      if (!updated) {
        throw new AppError('Stock purchase not found.', 404, 'PURCHASE_NOT_FOUND');
      }

      res.json(serializeStockPurchase(updated));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
