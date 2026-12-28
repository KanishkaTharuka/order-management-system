import { NextFunction, Request, Response } from 'express';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: 'Requested API route does not exist.',
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.code,
      message: err.message,
    });
    return;
  }

  // Log only safe summary without exposing PII or connection strings
  const safeMessage =
    err instanceof Error ? err.message : 'Unexpected server error';
  console.error('[PrivateProfit Backend Error]', safeMessage);

  res.status(500).json({
    error: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred while processing the request.',
  });
}
