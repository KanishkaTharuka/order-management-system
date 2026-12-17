import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  APP_NAME,
  APP_SELLER_BRAND,
  APP_VERSION,
  AppProfileRecord,
  AppSettingsState,
  DesktopRuntimeConfig,
} from '@toms/shared';
import {
  Building2,
  HardDriveDownload,
  Info,
  KeyRound,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import kanibizLogo from '../../../../assets/kanibiz-logo.png';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/FormControls';

export type SettingsTab = 'general' | 'about';

interface SettingsViewProps {
  settings: AppSettingsState;
  onUpdateSettings: (next: AppSettingsState) => void;
  runtimeConfig: DesktopRuntimeConfig | null;
  dbConnected: boolean;
  profile: AppProfileRecord;
  activeTab: SettingsTab;
  onChangeTab: (tab: SettingsTab) => void;
  onUpdateProfile: (companyName: string) => Promise<void>;
  onUploadLogo: (dataUrl: string) => Promise<void>;
  onDeleteLogo: () => Promise<void>;
  onLockNow: () => void;
  onBackupDatabase: (destinationPath: string) => Promise<void>;
  onDownloadBackup: () => Promise<void>;
  onChangePin: (currentPin: string, newPin: string) => Promise<{ ok: boolean; error?: string }>;
  onToast: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export function SettingsView({
  settings,
  onUpdateSettings,
  runtimeConfig,
  dbConnected,
  profile,
  activeTab,
  onChangeTab,
  onUpdateProfile,
  onUploadLogo,
  onDeleteLogo,
  onLockNow,
  onBackupDatabase,
  onDownloadBackup,
  onChangePin,
  onToast,
}: SettingsViewProps) {
  const [backingUpDb, setBackingUpDb] = useState(false);

  const [companyName, setCompanyName] = useState(profile.companyName);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);

  useEffect(() => {
    setCompanyName(profile.companyName);
  }, [profile.companyName]);

  const handleBackupNow = async () => {
    if (!window.tomsAPI?.selectBackupSavePath) return;
    const defaultName = `privateprofit-backup-${new Date().toISOString().slice(0, 10)}.db`;
    const dialogResult = await window.tomsAPI.selectBackupSavePath(defaultName);
    if (dialogResult.canceled || !dialogResult.filePath) return;
    setBackingUpDb(true);
    try {
      await onBackupDatabase(dialogResult.filePath);
    } finally {
      setBackingUpDb(false);
    }
  };

  const handleProfileSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = companyName.trim();
    if (!trimmed) {
      onToast('error', 'Company name required', 'Please enter your company or store name.');
      return;
    }
    setSavingProfile(true);
    try {
      await onUpdateProfile(trimmed);
      onToast('success', 'Company profile saved');
    } catch (err) {
      onToast('error', 'Failed to save profile', (err as Error).message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleLogoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      onToast('error', 'Invalid file type', 'Please select a PNG or JPG image.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      onToast('error', 'File too large', 'Logo must be 2 MB or smaller.');
      return;
    }

    setUploadingLogo(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      await onUploadLogo(dataUrl);
      onToast('success', 'Company logo updated');
    } catch (err) {
      onToast('error', 'Logo upload failed', (err as Error).message);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    setUploadingLogo(true);
    try {
      await onDeleteLogo();
      onToast('info', 'Company logo removed');
    } catch (err) {
      onToast('error', 'Failed to remove logo', (err as Error).message);
    } finally {
      setUploadingLogo(false);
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

  const version = runtimeConfig?.appVersion ?? APP_VERSION;
  const fallbackLetter = (companyName.trim() || APP_NAME).charAt(0).toUpperCase();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => onChangeTab('general')}
          className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
            activeTab === 'general'
              ? 'bg-primary text-primary-foreground'
              : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
          }`}
        >
          General &amp; Security
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('about')}
          className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${
            activeTab === 'about'
              ? 'bg-primary text-primary-foreground'
              : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
          }`}
        >
          <Info className="h-4 w-4" />
          About
        </button>
      </div>

      {activeTab === 'about' ? (
        <div className="mx-auto max-w-2xl">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{APP_NAME}</h2>
                  <p className="text-xs text-slate-500">
                    Version v{version} &middot; by {APP_SELLER_BRAND}
                  </p>
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                  <img
                    src={kanibizLogo}
                    alt={APP_SELLER_BRAND}
                    className="h-6 w-6 rounded object-cover"
                  />
                  <span className="text-xs font-semibold text-slate-700">{APP_SELLER_BRAND}</span>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-5 text-sm text-slate-700">
              <p className="leading-relaxed">
                PrivateProfit is a simple order management app for small businesses. Import orders
                from Excel or lead forms, confirm with customers, dispatch, track returns and stock,
                record income, expenses and ad spend, and see your profit, all offline on your own
                computer. Your data stays on your machine.
              </p>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Support &amp; Contact
                </p>
                <div className="flex flex-wrap gap-4 text-sm">
                  <a
                    href="tel:0775397531"
                    className="inline-flex items-center gap-2 font-medium text-primary hover:underline"
                  >
                    <Phone className="h-4 w-4" />
                    0775397531
                  </a>
                  <a
                    href="mailto:kanishkatharuka500@gmail.com"
                    className="inline-flex items-center gap-2 font-medium text-primary hover:underline"
                  >
                    <Mail className="h-4 w-4" />
                    kanishkatharuka500@gmail.com
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
                <p className="text-xs text-slate-500">
                  Keep a regular backup of your local database on an external drive or cloud folder.
                </p>
                <Button
                  size="sm"
                  onClick={() => void handleBackupNow()}
                  disabled={!dbConnected || backingUpDb || !window.tomsAPI?.selectBackupSavePath}
                >
                  <HardDriveDownload className="h-4 w-4" />
                  {backingUpDb ? 'Backing up...' : 'Backup now'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                <h2 className="text-base font-semibold text-slate-900">Company Profile</h2>
              </div>
              <p className="text-xs text-slate-500">
                Shown in the sidebar, header, PIN lock screen, and report exports.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={(e) => void handleProfileSubmit(e)} className="space-y-3">
                <div>
                  <label
                    htmlFor="company-name-input"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Company / Store Name <span className="text-red-500">*</span>
                  </label>
                  <Input
                    id="company-name-input"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g., Ceylon Glow Store"
                    maxLength={120}
                    required
                    className="mt-1"
                  />
                </div>
                <Button type="submit" size="sm" disabled={savingProfile || !dbConnected}>
                  {savingProfile ? 'Saving...' : 'Save Company Name'}
                </Button>
              </form>

              <div className="border-t border-slate-200 pt-4">
                <p className="text-xs font-semibold text-slate-700">Company Logo</p>
                <p className="text-xs text-slate-500">PNG or JPG, max 2 MB.</p>

                <div className="mt-3 flex items-center gap-4">
                  {profile.logoDataUrl ? (
                    <img
                      src={profile.logoDataUrl}
                      alt={companyName || 'Company logo'}
                      className="h-14 w-14 rounded-lg border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
                      {fallbackLetter}
                    </div>
                  )}

                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => void handleLogoFileChange(e)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={uploadingLogo || !dbConnected}
                      onClick={() => logoInputRef.current?.click()}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingLogo ? 'Uploading...' : profile.logoDataUrl ? 'Change Logo' : 'Upload Logo'}
                    </Button>
                    {profile.logoDataUrl && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingLogo || !dbConnected}
                        onClick={() => void handleRemoveLogo()}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <RefreshCw className="h-4 w-4 text-primary" />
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
                  className="h-4 w-4 rounded border-gray-300 accent-primary"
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
                <Shield className="h-4 w-4 text-primary" />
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
                  className="h-4 w-4 rounded border-gray-300 accent-primary disabled:opacity-60"
                />
              </div>

              {window.tomsAPI && (
                <form
                  onSubmit={(e) => void handlePinChangeSubmit(e)}
                  className="space-y-2 rounded-lg border border-slate-200 p-3"
                >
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
                <HardDriveDownload className="h-4 w-4 text-slate-700" />
                <h2 className="text-base font-semibold text-slate-900">Data &amp; Backup</h2>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs leading-relaxed text-slate-600">
              <p>
                All orders, products, suppliers, and finance records are stored locally in your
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
                  To restore a <code>.db</code> backup: close {APP_NAME} completely, replace{' '}
                  <code>toms.db</code> in your app data folder with your backup file (and delete any{' '}
                  <code>toms.db-wal</code> or <code>toms.db-shm</code> files if present), then reopen{' '}
                  {APP_NAME}.
                </p>
              </div>
              <p className="font-medium text-slate-700">
                Note: Raw uploaded Excel / CSV / .numbers files are never stored in the database.
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
