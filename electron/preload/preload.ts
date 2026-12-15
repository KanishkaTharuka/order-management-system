import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { DesktopRuntimeConfig, PinStatusResponse } from '@toms/shared';

contextBridge.exposeInMainWorld('tomsAPI', {
  getRuntimeConfig: (): Promise<DesktopRuntimeConfig> =>
    ipcRenderer.invoke('toms:get-runtime-config'),
  ping: (): Promise<string> => ipcRenderer.invoke('toms:ping'),
  getPinStatus: (): Promise<PinStatusResponse> => ipcRenderer.invoke('toms:pin-status'),
  setupPin: (pin: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('toms:pin-setup', pin),
  verifyPin: (
    pin: string,
  ): Promise<{ ok: boolean; error?: string; retryAfterSeconds?: number }> =>
    ipcRenderer.invoke('toms:pin-verify', pin),
  lockSession: (): Promise<boolean> => ipcRenderer.invoke('toms:pin-lock'),
  changePin: (
    currentPin: string,
    newPin: string,
  ): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('toms:pin-change', currentPin, newPin),
  selectImportFile: (): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('toms:select-import-file'),
  selectExportSavePath: (
    defaultFileName: string,
  ): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('toms:select-export-save-path', defaultFileName),
  selectBackupSavePath: (
    defaultFileName: string,
  ): Promise<{ canceled: boolean; filePath?: string }> =>
    ipcRenderer.invoke('toms:select-backup-save-path', defaultFileName),
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),
});
