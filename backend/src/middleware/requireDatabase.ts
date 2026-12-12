import { NextFunction, Request, Response } from 'express';
import { getDatabaseStatus, isDatabaseConnected } from '../config/database';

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
