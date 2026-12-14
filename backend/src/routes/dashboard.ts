import { Router } from 'express';
import { DashboardStats } from '@toms/shared';
import { requireDatabase } from '../middleware/requireDatabase';
import { OrderModel } from '../models/Order';

export function createDashboardRouter(): Router {
  const router = Router();
  router.use(requireDatabase);

  router.get('/stats', async (_req, res, next) => {
    try {
      const since48h = new Date(Date.now() - 48 * 60 * 60 * 1000);

      const [
        totalOrders,
        pendingOrders,
        contactingOrders,
        confirmedOrders,
        dispatchedOrders,
        returnedOrders,
        cancelledOrders,
        highPriorityOrders,
        recentImportsCount,
        recentUpdatesCount,
      ] = await Promise.all([
        OrderModel.countDocuments(),
        OrderModel.countDocuments({ status: 'PENDING' }),
        OrderModel.countDocuments({ status: 'CONTACTING_CUSTOMER' }),
        OrderModel.countDocuments({ status: 'CONFIRMED' }),
        OrderModel.countDocuments({ status: 'DISPATCHED' }),
        OrderModel.countDocuments({ status: 'RETURNED' }),
        OrderModel.countDocuments({ status: 'CANCELLED' }),
        OrderModel.countDocuments({ priority: 'HIGH' }),
        OrderModel.countDocuments({ importedDate: { $gte: since48h } }),
        OrderModel.countDocuments({ updatedDate: { $gte: since48h } }),
      ]);

      const stats: DashboardStats = {
        totalOrders,
        pendingOrders,
        contactingOrders,
        confirmedOrders,
        dispatchedOrders,
        returnedOrders,
        cancelledOrders,
        highPriorityOrders,
        recentImportsCount,
        recentUpdatesCount,
      };

      res.json(stats);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
