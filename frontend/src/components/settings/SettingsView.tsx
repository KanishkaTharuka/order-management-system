import { FormEvent, useState } from 'react';
import {
  APP_VERSION,
  AppSettingsState,
  DesktopRuntimeConfig,
  ORDER_PRIORITIES,
  ORDER_PRIORITY_LABELS,
  OrderPriority,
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
  atlasConfigured: boolean;
  atlasConnected: boolean;
  atlasMessage: string;
  onLockNow: () => void;
  onDownloadBackup: () => Promise<void>;
  onSaveAtlasUri: (uri: string) => Promise<void>;
  onChangePin: (currentPin: string, newPin: string) => Promise<{ ok: boolean; error?: string }>;
}

export function SettingsView({
  settings,
  onUpdateSettings,
  runtimeConfig,
  backendConnected,
  atlasConfigured,
  atlasConnected,
  atlasMessage,
  onLockNow,
  onDownloadBackup,
  onSaveAtlasUri,
  onChangePin,
}: SettingsViewProps) {
  const [atlasUriInput, setAtlasUriInput] = useState('');
  const [savingUri, setSavingUri] = useState(false);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  const handleSaveUri = async (e: FormEvent) => {
    e.preventDefault();
    if (!atlasUriInput.trim()) return;
    setSavingUri(true);
    try {
      await onSaveAtlasUri(atlasUriInput.trim());
      setAtlasUriInput('');
    } finally {
      setSavingUri(false);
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
            Configure automatic polling between your Windows and macOS computers.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
            <div>
              <p className="text-sm font-medium text-slate-900">Auto-Sync Polling</p>
              <p className="text-xs text-slate-500">
                Automatically checks MongoDB Atlas for updates made on your other laptop.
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

          <div>
            <label className="text-xs font-semibold text-slate-700">
              Default Priority for Newly Imported Orders
            </label>
            <Select
              aria-label="Default priority"
              value={settings.defaultPriority}
              onChange={(e) =>
                onUpdateSettings({
                  ...settings,
                  defaultPriority: e.target.value as OrderPriority,
                })
              }
              className="mt-1"
            >
              {ORDER_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {ORDER_PRIORITY_LABELS[p]}
                </option>
              ))}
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
            <h2 className="text-base font-semibold text-slate-900">MongoDB Atlas &amp; Runtime</h2>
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
            <span className="text-slate-500">MongoDB Atlas</span>
            <span
              className={
                atlasConnected
                  ? 'font-medium text-emerald-700'
                  : atlasConfigured
                    ? 'font-medium text-red-600'
                    : 'font-medium text-amber-700'
              }
            >
              {atlasConnected ? 'Connected' : atlasConfigured ? 'Connection Error' : 'Not Configured'}
            </span>
          </div>
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">{atlasMessage}</p>

          <form onSubmit={(e) => void handleSaveUri(e)} className="space-y-2 border-t border-slate-100 pt-3">
            <label className="text-xs font-semibold text-slate-700">
              Update MongoDB Atlas URI (stored in OS Keychain inside Electron, or use .env in dev)
            </label>
            <div className="flex gap-2">
              <Input
                type="password"
                value={atlasUriInput}
                onChange={(e) => setAtlasUriInput(e.target.value)}
                placeholder="mongodb+srv://user:password@cluster.mongodb.net/toms"
              />
              <Button type="submit" size="sm" disabled={savingUri || !atlasUriInput.trim()}>
                {savingUri ? 'Connecting...' : 'Connect'}
              </Button>
            </div>
          </form>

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
            Customer records live in your shared MongoDB Atlas cluster. Export a local JSON snapshot
            regularly if using the Atlas M0 Free Tier (which does not include automated cloud
            snapshots).
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void onDownloadBackup()}
            disabled={!atlasConnected}
          >
            <HardDriveDownload className="h-4 w-4" />
            Download JSON Backup
          </Button>
          <p className="font-medium text-slate-700">
            Note: Raw uploaded TikTok Excel/.numbers files are never stored in MongoDB.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
