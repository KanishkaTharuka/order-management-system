import { DesktopRuntimeConfig, PinStatusResponse } from '@privateprofit/shared';

export interface PrivateProfitDesktopAPI {
  getRuntimeConfig: () => Promise<DesktopRuntimeConfig>;
  ping: () => Promise<string>;
  getPinStatus: () => Promise<PinStatusResponse>;
  setupPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  verifyPin: (
    pin: string,
  ) => Promise<{ ok: boolean; error?: string; retryAfterSeconds?: number }>;
  lockSession: () => Promise<boolean>;
  changePin: (
    currentPin: string,
    newPin: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  saveAtlasUri: (uri: string) => Promise<{ ok: boolean; error?: string }>;
  selectImportFile: () => Promise<{ canceled: boolean; filePath?: string }>;
  selectExportSavePath: (
    defaultFileName: string,
  ) => Promise<{ canceled: boolean; filePath?: string }>;
  selectBackupSavePath: (
    defaultFileName: string,
  ) => Promise<{ canceled: boolean; filePath?: string }>;
  selectRestoreFile?: () => Promise<{ canceled: boolean; filePath?: string }>;
  getPathForFile?: (file: File) => string;
}

declare global {
  interface Window {
    privateProfitAPI?: PrivateProfitDesktopAPI;
  }
}

export {};
