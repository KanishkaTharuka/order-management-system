import { NextFunction, Request, Response } from 'express';
import { isSqliteInitialized } from '../db/client';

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
