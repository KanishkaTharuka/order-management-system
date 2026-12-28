import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import { APP_NAME, DesktopRuntimeConfig } from '@privateprofit/shared';
import { ensureBackendRunning, ManagedBackend } from './backendManager';
import { migrateLegacyUserData } from './migration';
import {
  changePin,
  getPinStatus,
  isSessionUnlocked,
  lockSession,
  setupPin,
  verifyPin,
} from './securityManager';

let mainWindow: BrowserWindow | null = null;
let managedBackend: ManagedBackend | null = null;

function resolveFrontendEntry(): { type: 'url'; target: string } | { type: 'file'; target: string } {
  const devUrl = process.env.PRIVATEPROFIT_DEV_URL;
  if (!app.isPackaged && devUrl) {
    return { type: 'url', target: devUrl };
  }

  const packagedPath = path.join(process.resourcesPath, 'frontend', 'dist', 'index.html');
  const workspacePath = path.resolve(__dirname, '../../../frontend/dist/index.html');
  const target = app.isPackaged && fs.existsSync(packagedPath) ? packagedPath : workspacePath;
  return { type: 'file', target };
}

function createMainWindow(): BrowserWindow {
  const preloadPath = path.resolve(__dirname, '../preload/preload.js');

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 680,
    title: APP_NAME,
    backgroundColor: '#FFFFFF',
    show: false,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  const entry = resolveFrontendEntry();
  const allowedFileUrl = entry.type === 'file' ? pathToFileURL(entry.target).href : null;

  // Prevent arbitrary external navigation or popup windows inside the app
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (entry.type === 'url' && targetUrl.startsWith(entry.target)) {
      return;
    }
    if (allowedFileUrl && targetUrl === allowedFileUrl) {
      return;
    }
    event.preventDefault();
  });

  win.once('ready-to-show', () => {
    if (process.env.PRIVATEPROFIT_SMOKE_EXIT !== '1') {
      win.show();
    }
  });

  if (process.env.PRIVATEPROFIT_SMOKE_EXIT === '1') {
    win.webContents.once('did-finish-load', () => {
      console.log('[PrivateProfit Electron Smoke] Window and backend verified.');
      setTimeout(() => app.quit(), 300);
    });
    win.webContents.once('did-fail-load', (_event, errorCode, errorDescription) => {
      console.error('[PrivateProfit Electron Smoke] Load failed:', errorCode, errorDescription);
      app.exit(1);
    });
  }

  if (entry.type === 'url') {
    void win.loadURL(entry.target);
  } else {
    void win.loadFile(entry.target);
  }

  return win;
}

function assertUnlocked(): void {
  if (!isSessionUnlocked()) {
    throw new Error('Application is locked. Unlock with your PIN first.');
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('privateprofit:ping', () => 'pong');

  ipcMain.handle('privateprofit:get-runtime-config', (): DesktopRuntimeConfig => {
    assertUnlocked();
    if (!managedBackend) {
      throw new Error('Local backend is not initialized yet.');
    }
    return {
      backendUrl: managedBackend.backendUrl,
      apiToken: managedBackend.apiToken,
      platform: process.platform,
      appVersion: app.getVersion(),
      isPackaged: app.isPackaged,
    };
  });

  ipcMain.handle('privateprofit:pin-status', () => getPinStatus());
  ipcMain.handle('privateprofit:pin-setup', (_e, pin: string) => setupPin(pin));
  ipcMain.handle('privateprofit:pin-verify', (_e, pin: string) => verifyPin(pin));
  ipcMain.handle('privateprofit:pin-lock', () => {
    lockSession();
    return true;
  });
  ipcMain.handle('privateprofit:pin-change', (_e, currentPin: string, newPin: string) =>
    changePin(currentPin, newPin),
  );

  ipcMain.handle('privateprofit:select-import-file', async () => {
    assertUnlocked();
    const result = await dialog.showOpenDialog(mainWindow ?? undefined!, {
      title: 'Select Order File',
      properties: ['openFile'],
      filters: [
        {
          name: 'Spreadsheets (.numbers, .xlsx, .xls, .csv)',
          extensions: ['numbers', 'xlsx', 'xls', 'csv'],
        },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }
    return { canceled: false, filePath: result.filePaths[0] };
  });

  ipcMain.handle('privateprofit:select-export-save-path', async (_e, defaultFileName: string) => {
    assertUnlocked();
    const result = await dialog.showSaveDialog(mainWindow ?? undefined!, {
      title: 'Save Confirmed Orders Excel File',
      defaultPath: defaultFileName,
      filters: [{ name: 'Excel Workbook (*.xlsx)', extensions: ['xlsx'] }],
    });
    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }
    return { canceled: false, filePath: result.filePath };
  });

  ipcMain.handle('privateprofit:select-backup-save-path', async (_e, defaultFileName: string) => {
    assertUnlocked();
    const result = await dialog.showSaveDialog(mainWindow ?? undefined!, {
      title: 'Save Database Backup',
      defaultPath: defaultFileName,
      filters: [{ name: 'Database Backup (*.db)', extensions: ['db'] }],
    });
    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }
    return { canceled: false, filePath: result.filePath };
  });

  ipcMain.handle('privateprofit:select-restore-file', async () => {
    assertUnlocked();
    const result = await dialog.showOpenDialog(mainWindow ?? undefined!, {
      title: 'Select Database Backup to Restore',
      properties: ['openFile'],
      filters: [{ name: 'SQLite Database (*.db)', extensions: ['db'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }
    return { canceled: false, filePath: result.filePaths[0] };
  });
}

function configureContentSecurityPolicy(isDevServer: boolean): void {
  const csp = isDevServer
    ? "default-src 'self'; script-src 'self' 'unsafe-inline' http://localhost:5173; style-src 'self' 'unsafe-inline'; connect-src 'self' http://127.0.0.1:* http://localhost:5173 ws://localhost:5173; img-src 'self' data:; font-src 'self' data:;"
    : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' http://127.0.0.1:*; img-src 'self' data:; font-src 'self' data:;";

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

app.setName(APP_NAME);

app.whenReady().then(async () => {
  try {
    migrateLegacyUserData();
    managedBackend = await ensureBackendRunning();
    const isDevServer = Boolean(!app.isPackaged && process.env.PRIVATEPROFIT_DEV_URL);
    configureContentSecurityPolicy(isDevServer);
    registerIpcHandlers();
    mainWindow = createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow();
      }
    });
  } catch (err) {
    console.error('[PrivateProfit Electron] Startup failed:', err);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  managedBackend?.stop();
  managedBackend = null;
});
