import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';

/**
 * Constant-time bearer token check so local browser tabs or other local
 * processes cannot invoke PrivateProfit API endpoints without the Electron session token.
 */
export function requireApiToken(expectedToken: string) {
  const expectedBuffer = Buffer.from(expectedToken, 'utf8');

  return (req: Request, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Missing or invalid authorization token.',
      });
      return;
    }

    const providedToken = authHeader.slice('Bearer '.length).trim();
    const providedBuffer = Buffer.from(providedToken, 'utf8');

    if (
      providedBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(providedBuffer, expectedBuffer)
    ) {
      res.status(401).json({
        error: 'UNAUTHORIZED',
        message: 'Invalid authorization token.',
      });
      return;
    }

    next();
  };
}
