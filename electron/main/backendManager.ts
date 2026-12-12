import crypto from 'crypto';
import net from 'net';
import path from 'path';
import { app, utilityProcess, UtilityProcess } from 'electron';
import { getStoredAtlasUri } from './securityManager';

export interface ManagedBackend {
  backendUrl: string;
  apiToken: string;
  stop: () => void;
}

function getFreePort(host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, host, () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => reject(new Error('Failed to allocate local port')));
        return;
      }
      const port = addr.port;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHealth(url: string, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(`${url}/api/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // Backend still starting; retry shortly
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Local backend did not become healthy within ${timeoutMs}ms`);
}

export async function ensureBackendRunning(): Promise<ManagedBackend> {
  // In dev mode (`npm run dev`), backend is started externally with tsx watch
  const externalDevUrl = process.env.TOMS_BACKEND_URL;
  if (!app.isPackaged && externalDevUrl) {
    const devToken =
      process.env.TOMS_API_TOKEN || 'dev-local-session-token-change-in-env';
    await waitForHealth(externalDevUrl);
    return {
      backendUrl: externalDevUrl,
      apiToken: devToken,
      stop: () => {
        // Managed by concurrently in dev mode
      },
    };
  }

  // Standalone / production mode: spawn compiled Express backend inside Electron utilityProcess
  const host = '127.0.0.1';
  const port = await getFreePort(host);
  const apiToken = crypto.randomBytes(32).toString('hex');

  const asarBackendEntry = path.resolve(__dirname, '../../../backend/dist/server.js');
  const resourcesBackendEntry = path.join(
    process.resourcesPath,
    'backend',
    'dist',
    'server.js',
  );
  const backendEntry =
    app.isPackaged && require('fs').existsSync(resourcesBackendEntry)
      ? resourcesBackendEntry
      : asarBackendEntry;

  const storedAtlasUri = getStoredAtlasUri();

  const child: UtilityProcess = utilityProcess.fork(backendEntry, [], {
    env: {
      ...process.env,
      NODE_ENV: app.isPackaged ? 'production' : 'development',
      BACKEND_HOST: host,
      BACKEND_PORT: String(port),
      TOMS_API_TOKEN: apiToken,
      CORS_ORIGINS: app.isPackaged ? '' : 'http://localhost:5173,http://127.0.0.1:5173',
      ...(storedAtlasUri && !process.env.MONGODB_URI ? { MONGODB_URI: storedAtlasUri } : {}),
    },
  });

  const backendUrl = `http://${host}:${port}`;
  await waitForHealth(backendUrl);

  return {
    backendUrl,
    apiToken,
    stop: () => {
      try {
        child.kill();
      } catch {
        // Already exited
      }
    },
  };
}
