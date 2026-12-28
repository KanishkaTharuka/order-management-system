import cors from 'cors';
import express, { Express } from 'express';
import helmet from 'helmet';
import { BackendEnv } from './config/env';
import { requireApiToken } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createBackupRouter } from './routes/backup';
import { createDashboardRouter } from './routes/dashboard';
import { createExportsRouter } from './routes/exports';
import { createFinanceAdsRouter } from './routes/financeAds';
import { createFinanceCategoriesRouter } from './routes/financeCategories';
import { createFinanceEntriesRouter } from './routes/financeEntries';
import { createFinanceReportsRouter } from './routes/financeReports';
import { createFinanceSettingsRouter } from './routes/financeSettings';
import { createHealthRouter } from './routes/health';
import { createImportsRouter } from './routes/imports';
import { createLocationsRouter } from './routes/locations';
import { createOrdersRouter } from './routes/orders';
import { createProductsRouter } from './routes/products';
import { createProfileRouter } from './routes/profile';
import { createPurchasesRouter } from './routes/purchases';
import { createSuppliersRouter } from './routes/suppliers';
import { createSystemRouter } from './routes/system';

export function createApp(env: BackendEnv): Express {
  const app = express();

  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || origin === 'null' || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not permitted by CORS policy'));
      },
      credentials: false,
    }),
  );

  const defaultJson = express.json({ limit: '2mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/v1/imports/stage' || req.path === '/api/v1/profile/logo') {
      next();
      return;
    }
    defaultJson(req, res, next);
  });

  // Public local health probe (contains no customer data)
  app.use('/api/health', createHealthRouter(env));

  // Protected API routes requiring per-session Bearer token
  app.use('/api/v1', requireApiToken(env.PRIVATEPROFIT_API_TOKEN));
  app.use('/api/v1/system', createSystemRouter());
  app.use('/api/v1/profile', createProfileRouter(env));
  app.use('/api/v1/dashboard', createDashboardRouter());
  app.use('/api/v1/orders', createOrdersRouter());
  app.use('/api/v1/imports', createImportsRouter());
  app.use('/api/v1/exports', createExportsRouter());
  app.use('/api/v1/locations', createLocationsRouter());
  app.use('/api/v1/products', createProductsRouter());
  app.use('/api/v1/suppliers', createSuppliersRouter());
  app.use('/api/v1/purchases', createPurchasesRouter());
  app.use('/api/v1/finance/categories', createFinanceCategoriesRouter());
  app.use('/api/v1/finance/entries', createFinanceEntriesRouter());
  app.use('/api/v1/finance/ads', createFinanceAdsRouter());
  app.use('/api/v1/finance/reports', createFinanceReportsRouter());
  app.use('/api/v1/finance/settings', createFinanceSettingsRouter());
  app.use('/api/v1/backup', createBackupRouter(env));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
