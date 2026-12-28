import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { DEFAULT_BACKEND_HOST, DEFAULT_BACKEND_PORT } from '@privateprofit/shared';

// Load root .env if present (development convenience; production Electron passes env directly)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  BACKEND_HOST: z.string().min(1).default(DEFAULT_BACKEND_HOST),
  BACKEND_PORT: z.coerce.number().int().min(0).max(65535).default(DEFAULT_BACKEND_PORT),
  PRIVATEPROFIT_API_TOKEN: z
    .string()
    .min(12)
    .default('dev-local-session-token-change-in-env'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173,http://127.0.0.1:5173'),
  PRIVATEPROFIT_DB_PATH: z
    .string()
    .min(1)
    .default(path.resolve(__dirname, '../../data/privateprofit.db')),
  PRIVATEPROFIT_USER_DATA_DIR: z
    .string()
    .min(1)
    .optional(),
});

export type BackendEnv = z.infer<typeof envSchema>;

export function loadEnv(): BackendEnv {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid backend environment configuration: ${issues}`);
  }
  return parsed.data;
}
