import http from 'http';
import { AddressInfo } from 'net';
import { createApp } from './app';
import { BackendEnv, loadEnv } from './config/env';
import { closeSqliteDatabase, initSqliteDatabase } from './db/client';
import { startAdSpendScheduler } from './services/adSpendScheduler';

export interface StartedBackend {
  server: http.Server;
  port: number;
  host: string;
  close: () => Promise<void>;
}

export async function startServer(customEnv?: BackendEnv): Promise<StartedBackend> {
  const env = customEnv ?? loadEnv();

  // Initialize local SQLite database (migrations run automatically on startup)
  if (env.NODE_ENV !== 'test') {
    initSqliteDatabase(env.PRIVATEPROFIT_DB_PATH);
  }

  const app = createApp(env);
  const stopAdScheduler = env.NODE_ENV === 'test' ? () => {} : startAdSpendScheduler();

  return new Promise((resolve, reject) => {
    const server = app.listen(env.BACKEND_PORT, env.BACKEND_HOST, () => {
      const address = server.address() as AddressInfo | null;
      const boundPort = address?.port ?? env.BACKEND_PORT;
      console.log(
        `[PrivateProfit Backend] Listening on http://${env.BACKEND_HOST}:${boundPort} (${env.NODE_ENV})`,
      );
      resolve({
        server,
        port: boundPort,
        host: env.BACKEND_HOST,
        close: async () => {
          stopAdScheduler();
          await new Promise<void>((resClose, rejClose) => {
            server.close((err) => {
              if (err) rejClose(err);
              else resClose();
            });
          });
          closeSqliteDatabase();
        },
      });
    });

    server.on('error', (err) => {
      reject(err);
    });
  });
}

if (require.main === module) {
  startServer()
    .then((started) => {
      const shutdown = async () => {
        console.log('[PrivateProfit Backend] Shutting down gracefully...');
        await started.close();
        process.exit(0);
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('[PrivateProfit Backend] Failed to start:', err);
      process.exit(1);
    });
}
