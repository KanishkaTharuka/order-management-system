import crypto from 'crypto';
import { Router } from 'express';
import {
  createOrderSqlite,
  getOrderByIdSqlite,
  isValidUuid,
  listOrdersSqlite,
  serializeOrderRow,
  updateOrderSqlite,
} from '../db/repositories/ordersRepo';
import { AppError } from '../middleware/errorHandler';
import { requireSqlite } from '../middleware/requireDatabase';
import { dispatchOrderWithFinance } from '../services/orderDispatchFinanceService';
import { returnOrderWithFinance } from '../services/orderReturnFinanceService';
import {
  createOrderSchema,
  orderListQuerySchema,
  returnOrderSchema,
  updateOrderSchema,
} from '../validators/orderValidators';

function buildDedupeKey(orderId: string, phoneNumber: string, product: string): string {
  const normalized = `${orderId.trim().toLowerCase()}|${phoneNumber.replace(/\s+/g, '')}|${product.trim().toLowerCase()}`;
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32);
}

export function createOrdersRouter(): Router {
  const router = Router();
  router.use(requireSqlite);

  router.get('/', (req, res, next) => {
    try {
      const parsed = orderListQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid query filters',
          400,
          'VALIDATION_ERROR',
        );
      }

      const response = listOrdersSqlite(parsed.data);
      res.json(response);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', (req, res, next) => {
    try {
      const parsed = createOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid order payload',
          400,
          'VALIDATION_ERROR',
        );
      }

      const data = parsed.data;
      const created = createOrderSqlite({
        ...data,
        dedupeKey: buildDedupeKey(data.orderId, data.phoneNumber, data.product),
      });

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
        throw new AppError('Invalid order identifier.', 400, 'INVALID_ID');
      }
      const order = getOrderByIdSqlite(req.params.id);
      if (!order) {
        throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
      }
      res.json(serializeOrderRow(order));
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
        throw new AppError('Invalid order identifier.', 400, 'INVALID_ID');
      }

      const parsed = updateOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          parsed.error.issues[0]?.message ?? 'Invalid order update payload',
          400,
          'VALIDATION_ERROR',
        );
      }

      const { expectedVersion, ...fields } = parsed.data;

      if (fields.status === 'DISPATCHED') {
        const dispatchedOrder = dispatchOrderWithFinance(
          req.params.id,
          fields,
          expectedVersion,
        );
        res.json(dispatchedOrder);
        return;
      }

      const updated = updateOrderSqlite(req.params.id, fields, expectedVersion);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/return', (req, res, next) => {
    try {
      if (!isValidUuid(req.params.id)) {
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

      const returnedOrder = returnOrderWithFinance(req.params.id, parsed.data);
      res.json(returnedOrder);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
