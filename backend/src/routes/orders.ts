import crypto from 'crypto';
import { Router } from 'express';
import { FilterQuery, Types } from 'mongoose';
import { OrderListResponse, OrderSortOption } from '@toms/shared';
import { AppError } from '../middleware/errorHandler';
import { requireDatabase } from '../middleware/requireDatabase';
import { OrderDocument, OrderModel, serializeOrder } from '../models/Order';
import {
  assertOrderUpdateAllowed,
  dispatchOrderWithFinance,
  LOCKED_RETURNED_MESSAGE,
} from '../services/orderDispatchFinanceService';
import { returnOrderWithFinance } from '../services/orderReturnFinanceService';
import {
  createOrderSchema,
  orderListQuerySchema,
  returnOrderSchema,
  updateOrderSchema,
} from '../validators/orderValidators';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDedupeKey(orderId: string, phoneNumber: string, product: string): string {
  const normalized = `${orderId.trim().toLowerCase()}|${phoneNumber.replace(/\s+/g, '')}|${product.trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32);
}

function getMongooseSort(sortBy: OrderSortOption): Record<string, 1 | -1> {
  switch (sortBy) {
    case 'OLDEST':
      return { importedDate: 1, _id: 1 };
    case 'RECENTLY_UPDATED':
      return { updatedDate: -1, _id: -1 };
    case 'NEWEST':
    default:
      return { importedDate: -1, _id: -1 };
  }
}

export function createOrdersRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/', async (req, res, next) => {
    try {
      const parsed = orderListQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid query filters', 400, 'VALIDATION_ERROR');
      }

      const query = parsed.data;
      const filter: FilterQuery<OrderDocument> = {};

      if (query.search) {
        const regex = new RegExp(escapeRegex(query.search), 'i');
        filter.$or = [
          { orderId: regex },
          { customerName: regex },
          { phoneNumber: regex },
          { product: regex },
          { address: regex },
        ];
      }

      if (query.status !== 'ALL') filter.status = query.status;
      if (query.returnCondition && query.returnCondition !== 'ALL') {
        filter.returnCondition = query.returnCondition;
      }
      if (query.priority !== 'ALL') filter.priority = query.priority;
      if (query.province) filter.province = query.province;
      if (query.district) filter.district = query.district;
      if (query.city) filter.city = query.city;
      if (query.product) filter.product = query.product;

      if (query.dateFrom || query.dateTo) {
        const dateFilter: { $gte?: Date; $lte?: Date } = {};
        if (query.dateFrom) {
          const from = new Date(query.dateFrom);
          if (!Number.isNaN(from.getTime())) dateFilter.$gte = from;
        }
        if (query.dateTo) {
          const to = new Date(query.dateTo);
          if (!Number.isNaN(to.getTime())) {
            to.setHours(23, 59, 59, 999);
            dateFilter.$lte = to;
          }
        }
        if (dateFilter.$gte || dateFilter.$lte) {
          filter.importedDate = dateFilter;
        }
      }

      const skip = (query.page - 1) * query.limit;

      let itemsDocs: OrderDocument[];
      if (
        query.sortBy === 'HIGH_PRIORITY_FIRST' ||
        query.sortBy === 'LOW_PRIORITY_FIRST'
      ) {
        const direction = query.sortBy === 'HIGH_PRIORITY_FIRST' ? -1 : 1;
        const aggRows = await OrderModel.aggregate<OrderDocument>([
          { $match: filter },
          {
            $addFields: {
              priorityWeight: {
                $switch: {
                  branches: [
                    { case: { $eq: ['$priority', 'HIGH'] }, then: 3 },
                    { case: { $eq: ['$priority', 'MEDIUM'] }, then: 2 },
                  ],
                  default: 1,
                },
              },
            },
          },
          { $sort: { priorityWeight: direction, importedDate: -1, _id: -1 } },
          { $skip: skip },
          { $limit: query.limit },
        ]);
        itemsDocs = aggRows.map((doc) => new OrderModel(doc));
      } else {
        itemsDocs = await OrderModel.find(filter)
          .sort(getMongooseSort(query.sortBy))
          .skip(skip)
          .limit(query.limit);
      }

      const [
        total,
        allCount,
        pendingCount,
        contactingCount,
        confirmedCount,
        dispatchedCount,
        returnedCount,
        cancelledCount,
        products,
      ] = await Promise.all([
        OrderModel.countDocuments(filter),
        OrderModel.countDocuments(),
        OrderModel.countDocuments({ status: 'PENDING' }),
        OrderModel.countDocuments({ status: 'CONTACTING_CUSTOMER' }),
        OrderModel.countDocuments({ status: 'CONFIRMED' }),
        OrderModel.countDocuments({ status: 'DISPATCHED' }),
        OrderModel.countDocuments({ status: 'RETURNED' }),
        OrderModel.countDocuments({ status: 'CANCELLED' }),
        OrderModel.distinct('product'),
      ]);

      const response: OrderListResponse = {
        items: itemsDocs.map(serializeOrder),
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
        counts: {
          all: allCount,
          pending: pendingCount,
          contacting: contactingCount,
          confirmed: confirmedCount,
          dispatched: dispatchedCount,
          returned: returnedCount,
          cancelled: cancelledCount,
        },
        products: products.filter(Boolean).sort(),
      };

      res.json(response);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid order payload', 400, 'VALIDATION_ERROR');
      }

      const data = parsed.data;
      const created = await OrderModel.create({
        ...data,
        dedupeKey: buildDedupeKey(data.orderId, data.phoneNumber, data.product),
        status: 'PENDING',
        callOutcome: 'NONE',
        importedDate: new Date(),
        version: 1,
      });

      res.status(201).json(serializeOrder(created));
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      if (!Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid order identifier.', 400, 'INVALID_ID');
      }
      const order = await OrderModel.findById(req.params.id);
      if (!order) {
        throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
      }
      res.json(serializeOrder(order));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      if (!Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid order identifier.', 400, 'INVALID_ID');
      }

      const parsed = updateOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(parsed.error.issues[0]?.message ?? 'Invalid order update payload', 400, 'VALIDATION_ERROR');
      }

      const { expectedVersion, ...fields } = parsed.data;

      if (fields.status === 'DISPATCHED') {
        const dispatchedOrder = await dispatchOrderWithFinance(
          req.params.id,
          fields,
          expectedVersion,
        );
        res.json(serializeOrder(dispatchedOrder));
        return;
      }

      const touchesLockedField =
        fields.status !== undefined ||
        fields.quantity !== undefined ||
        fields.orderAmount !== undefined ||
        fields.product !== undefined;

      if (touchesLockedField) {
        const existing = await OrderModel.findById(req.params.id);
        if (!existing) {
          throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
        }
        assertOrderUpdateAllowed(existing, fields);
      }

      const updateSet: Record<string, unknown> = { ...fields };

      if (fields.status === 'CANCELLED') {
        updateSet.cancelledAt = new Date();
      } else if (fields.status) {
        updateSet.cancelledAt = null;
      }

      const matchFilter: FilterQuery<OrderDocument> =
        expectedVersion !== undefined
          ? { _id: req.params.id, status: { $ne: 'RETURNED' }, version: expectedVersion }
          : { _id: req.params.id, status: { $ne: 'RETURNED' } };

      const updated = await OrderModel.findOneAndUpdate(
        matchFilter,
        {
          $set: updateSet,
          $inc: { version: 1 },
        },
        { new: true, runValidators: true },
      );

      if (!updated) {
        if (expectedVersion !== undefined) {
          const exists = await OrderModel.exists({ _id: req.params.id });
          if (exists) {
            throw new AppError(
              'This order was updated on another device. Refresh and review the latest details before saving.',
              409,
              'VERSION_CONFLICT',
            );
          }
        } else {
          const isReturned = await OrderModel.exists({
            _id: req.params.id,
            status: 'RETURNED',
          });
          if (isReturned) {
            throw new AppError(LOCKED_RETURNED_MESSAGE, 400, 'ORDER_LOCKED');
          }
        }
        throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
      }

      res.json(serializeOrder(updated));
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/return', async (req, res, next) => {
    try {
      if (!Types.ObjectId.isValid(req.params.id)) {
        throw new AppError('Invalid order identifier.', 400, 'INVALID_ID');
      }

      const parsed = returnOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid order return payload',
          400,
          'VALIDATION_ERROR',
        );
      }

      const returnedOrder = await returnOrderWithFinance(req.params.id, parsed.data);
      res.json(serializeOrder(returnedOrder));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
