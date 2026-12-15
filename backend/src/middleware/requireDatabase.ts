import { NextFunction, Request, Response } from 'express';
import { getDatabaseStatus, isDatabaseConnected } from '../config/database';
import { isSqliteInitialized } from '../db/client';

export function requireDatabase(_req: Request, res: Response, next: NextFunction): void {
  if (isDatabaseConnected()) {
    next();
    return;
  }

  const status = getDatabaseStatus();
  res.status(503).json({
    error: status.configured ? 'DATABASE_UNAVAILABLE' : 'DATABASE_NOT_CONFIGURED',
    message: status.message,
  });
}

export function requireSqlite(_req: Request, res: Response, next: NextFunction): void {
  if (isSqliteInitialized()) {
    next();
    return;
  }

  res.status(503).json({
    error: 'DATABASE_UNAVAILABLE',
    message: 'SQLite database has not been initialized.',
  });
}
