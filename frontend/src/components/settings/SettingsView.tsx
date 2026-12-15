import { FormEvent, useState } from 'react';
import {
  APP_VERSION,
  AppSettingsState,
  DesktopRuntimeConfig,
} from '@toms/shared';
import { Database, HardDriveDownload, KeyRound, Lock, RefreshCw, Shield } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/FormControls';

interface SettingsViewProps {
  settings: AppSettingsState;
  onUpdateSettings: (next: AppSettingsState) => void;
  runtimeConfig: DesktopRuntimeConfig | null;
  backendConnected: boolean;
  dbConnected: boolean;
  dbMessage: string;
  onLockNow: () => void;
  onBackupDatabase: (destinationPath: string) => Promise<void>;
  onDownloadBackup: () => Promise<void>;
  onChangePin: (currentPin: string, newPin: string) => Promise<{ ok: boolean; error?: string }>;
}

export function SettingsView({
  settings,
  onUpdateSettings,
  runtimeConfig,
  backendConnected,
  dbConnected,
  dbMessage,
  onLockNow,
  onBackupDatabase,
  onDownloadBackup,
  onChangePin,
}: SettingsViewProps) {
  const [backingUpDb, setBackingUpDb] = useState(false);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  const handleBackupNow = async () => {
    if (!window.tomsAPI?.selectBackupSavePath) return;
    const defaultName = `toms-backup-${new Date().toISOString().slice(0, 10)}.db`;
    const dialogResult = await window.tomsAPI.selectBackupSavePath(defaultName);
    if (dialogResult.canceled || !dialogResult.filePath) return;
    setBackingUpDb(true);
    try {
      await onBackupDatabase(dialogResult.filePath);
    } finally {
      setBackingUpDb(false);
    }
  };

  const handlePinChangeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await onChangePin(currentPin.trim(), newPin.trim());
    if (res.ok) {
      setPinMsg('PIN updated securely.');
      setCurrentPin('');
      setNewPin('');
    } else {
      setPinMsg(res.error ?? 'Unable to update PIN.');
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">Synchronization &amp; Defaults</h2>
          </div>
          <p className="text-xs text-slate-500">
            Configure automatic background refresh for your local workspace.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
            <div>
              <p className="text-sm font-medium text-slate-900">Auto-Refresh Polling</p>
              <p className="text-xs text-slate-500">
                Automatically refreshes orders and dashboard data in the background.
              </p>
            </div>
            <input
              type="checkbox"
              aria-label="Enable auto-sync polling"
              checked={settings.autoSyncEnabled}
              onChange={(e) =>
                onUpdateSettings({ ...settings, autoSyncEnabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Refresh Interval</label>
            <Select
              aria-label="Refresh interval"
              value={settings.refreshIntervalMs}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  refreshIntervalMs: Number(e.target.value),
                })
              }
              className="mt-1"
            >
              <option value={5000}>Every 5 seconds</option>
              <option value={8000}>Every 8 seconds (Recommended)</option>
              <option value={10000}>Every 10 seconds</option>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Startup Security &amp; PIN Lock</h2>
          </div>
          <p className="text-xs text-slate-500">
            Protect confidential customer phone numbers and addresses on startup.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
            <div>
              <p className="text-sm font-medium text-slate-900">Require PIN on Startup</p>
              <p className="text-xs text-slate-500">
                Salted scrypt hash encrypted via Windows Credential Manager / macOS Keychain.
                {window.tomsAPI ? ' Always enforced in desktop mode.' : ''}
              </p>
            </div>
            <input
              type="checkbox"
              aria-label="Require PIN on startup"
              checked={window.tomsAPI ? true : settings.pinLockEnabled}
              disabled={Boolean(window.tomsAPI)}
              onChange={(e) =>
                onUpdateSettings({ ...settings, pinLockEnabled: e.target.checked })
              }
              className="h-4 w-4 rounded border-slate-300 text-blue-600 disabled:opacity-60"
            />
          </div>

          {window.tomsAPI && (
            <form onSubmit={(e) => void handlePinChangeSubmit(e)} className="space-y-2 rounded-lg border border-slate-200 p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <KeyRound className="h-3.5 w-3.5" /> Change App PIN
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  type="password"
                  inputMode="numeric"
                  placeholder="Current PIN"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                />
                <Input
                  type="password"
                  inputMode="numeric"
                  placeholder="New PIN (4-8 digits)"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                />
              </div>
              {pinMsg && <p className="text-xs text-slate-600">{pinMsg}</p>}
              <Button type="submit" size="sm" variant="outline">
                Update PIN
              </Button>
            </form>
          )}

          <Button variant="outline" onClick={onLockNow}>
            <Lock className="h-4 w-4" />
            Lock Application Now
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">Database &amp; Runtime</h2>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-500">Local Express API</span>
            <span className={backendConnected ? 'font-medium text-emerald-700' : 'font-medium text-red-600'}>
              {backendConnected ? 'Connected (127.0.0.1)' : 'Disconnected'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Local SQLite Database</span>
            <span className={dbConnected ? 'font-medium text-emerald-700' : 'font-medium text-red-600'}>
              {dbConnected ? 'Connected' : 'Unavailable'}
            </span>
          </div>
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{dbMessage}</p>

          <div className="flex justify-between pt-2 text-xs">
            <span className="text-slate-500">
              Platform: {runtimeConfig?.platform ?? 'browser-preview'}
            </span>
            <span className="text-slate-500">
              Version: v{runtimeConfig?.appVersion ?? APP_VERSION}
            </span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <HardDriveDownload className="h-4 w-4 text-slate-700" />
            <h2 className="text-base font-semibold text-slate-900">Backup &amp; Recovery</h2>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-xs leading-relaxed text-slate-600">
          <p>
            All orders, products, suppliers, and finance records are stored locally in your SQLite
            database (<code>toms.db</code>). Save a backup copy regularly to a safe folder or
            external drive.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => void handleBackupNow()}
              disabled={!dbConnected || backingUpDb || !window.tomsAPI?.selectBackupSavePath}
            >
              <HardDriveDownload className="h-4 w-4" />
              {backingUpDb ? 'Backing up...' : 'Backup now'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void onDownloadBackup()}
              disabled={!dbConnected}
            >
              <HardDriveDownload className="h-4 w-4" />
              Download JSON Backup
            </Button>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <p className="font-semibold text-slate-900">Restore from backup</p>
            <p className="mt-1">
              To restore a <code>.db</code> backup: close TOMS completely, replace{' '}
              <code>toms.db</code> in your app data folder with your backup file (and delete any{' '}
              <code>toms.db-wal</code> or <code>toms.db-shm</code> files if present), then reopen
              TOMS.
            </p>
          </div>
          <p className="font-medium text-slate-700">
            Note: Raw uploaded TikTok Excel/.numbers files are never stored in the database.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
