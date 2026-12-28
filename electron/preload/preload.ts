import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { DesktopRuntimeConfig, PinStatusResponse } from '@privateprofit/shared';

contextBridge.exposeInMainWorld('privateProfitAPI', {
  getRuntimeConfig: (): Promise<DesktopRuntimeConfig> =>
    ipcRenderer.invoke('privateprofit:get-runtime-config'),
  ping: (): Promise<string> => ipcRenderer.invoke('privateprofit:ping'),
  getPinStatus: (): Promise<PinStatusResponse> => ipcRenderer.invoke('privateprofit:pin-status'),
  setupPin: (pin: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('privateprofit:pin-setup', pin),
  verifyPin: (
    pin: string,
  ): Promise<{ ok: boolean; error?: string; retryAfterSeconds?: number }> =>
    ipcRenderer.invoke('privateprofit:pin-verify', pin),
  lockSession: (): Promise<boolean> => ipcRenderer.invoke('privateprofit:pin-lock'),
  changePin: (
    currentPin: string,
    newPin: string,
  ): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('privateprofit:pin-change', currentPin, newPin),
  selectImportFile: (): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('privateprofit:select-import-file'),
  selectExportSavePath: (
    defaultFileName: string,
  ): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('privateprofit:select-export-save-path', defaultFileName),
  selectBackupSavePath: (
    defaultFileName: string,
  ): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('privateprofit:select-backup-save-path', defaultFileName),
  selectRestoreFile: (): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('privateprofit:select-restore-file'),
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),
});
