import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  APP_NAME,
  APP_SELLER_BRAND,
  APP_VERSION,
  AppProfileRecord,
  AppSettingsState,
  BackupInspectResponse,
  DesktopRuntimeConfig,
  LocationEntry,
  ORDER_PRIORITIES,
  ORDER_PRIORITY_LABELS,
  OrderPriority,
} from '@privateprofit/shared';
import {
  Building2,
  HardDriveDownload,
  Info,
  KeyRound,
  Lock,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import kanibizLogo from '../../../../assets/kanibiz-logo.png';
import { FinanceSettingsView } from '@/components/finance/FinanceSettingsView';
import { LocationManagementView } from '@/components/locations/LocationManagementView';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { Input, Select } from '@/components/ui/FormControls';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useTheme } from '@/hooks/useTheme';
import { cn, formatDateTime } from '@/utils/formatters';

export type SettingsTab =
  | 'general'
  | 'business'
  | 'finance'
  | 'locations'
  | 'security'
  | 'about';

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
  onInspectRestoreBackup?: (filePath: string) => Promise<BackupInspectResponse>;
  onRestoreDatabase?: (filePath: string) => Promise<void>;
  onDownloadBackup: () => Promise<void>;
  onChangePin: (currentPin: string, newPin: string) => Promise<{ ok: boolean; error?: string }>;
  locations?: LocationEntry[];
  onAddLocation?: (province: string, district: string, city: string) => void;
  onToggleLocationActive?: (id: string) => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const SETTINGS_NAV: Array<{
  id: SettingsTab;
  label: string;
  icon: typeof RefreshCw;
}> = [
  { id: 'general', label: 'General', icon: RefreshCw },
  { id: 'business', label: 'Business Profile', icon: Building2 },
  { id: 'finance', label: 'Finance Defaults', icon: SlidersHorizontal },
  { id: 'locations', label: 'Locations', icon: MapPin },
  { id: 'security', label: 'Security & Backup', icon: Shield },
  { id: 'about', label: 'About & Support', icon: Info },
];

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
  onInspectRestoreBackup,
  onRestoreDatabase,
  onDownloadBackup,
  onChangePin,
  locations = [],
  onAddLocation,
  onToggleLocationActive,
  onToast,
}: SettingsViewProps) {
  const { colorRowsByStatus, setColorRowsByStatus } = useTheme();
  const [backingUpDb, setBackingUpDb] = useState(false);
  const [inspectingBackup, setInspectingBackup] = useState(false);
  const [restoringDb, setRestoringDb] = useState(false);
  const [restoreCandidatePath, setRestoreCandidatePath] = useState<string | null>(null);
  const [restorePreview, setRestorePreview] = useState<BackupInspectResponse | null>(null);
  const [restoreConfirmText, setRestoreConfirmText] = useState('');

  const closeRestoreDialog = useCallback(() => {
    if (restoringDb) return;
    setRestoreCandidatePath(null);
    setRestorePreview(null);
    setRestoreConfirmText('');
  }, [restoringDb]);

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
    if (!window.privateProfitAPI?.selectBackupSavePath) return;
    const defaultName = `privateprofit-backup-${new Date().toISOString().slice(0, 10)}.db`;
    const dialogResult = await window.privateProfitAPI.selectBackupSavePath(defaultName);
    if (dialogResult.canceled || !dialogResult.filePath) return;
    setBackingUpDb(true);
    try {
      await onBackupDatabase(dialogResult.filePath);
    } finally {
      setBackingUpDb(false);
    }
  };

  const handlePickRestoreFile = async () => {
    if (!window.privateProfitAPI?.selectRestoreFile || !onInspectRestoreBackup) return;
    const dialogResult = await window.privateProfitAPI.selectRestoreFile();
    if (dialogResult.canceled || !dialogResult.filePath) return;

    setInspectingBackup(true);
    try {
      const info = await onInspectRestoreBackup(dialogResult.filePath);
      setRestoreCandidatePath(dialogResult.filePath);
      setRestorePreview(info);
      setRestoreConfirmText('');
    } catch (err) {
      onToast(
        'error',
        'Invalid backup file',
        err instanceof Error ? err.message : 'Unable to validate the selected backup file.',
      );
    } finally {
      setInspectingBackup(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreCandidatePath || !onRestoreDatabase || restoreConfirmText.trim() !== 'RESTORE') {
      return;
    }
    setRestoringDb(true);
    try {
      await onRestoreDatabase(restoreCandidatePath);
      setRestoreCandidatePath(null);
      setRestorePreview(null);
      setRestoreConfirmText('');
    } catch (err) {
      onToast(
        'error',
        'Restore failed',
        err instanceof Error ? err.message : 'Unable to restore database from backup.',
      );
    } finally {
      setRestoringDb(false);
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
    <div className="flex flex-col gap-6 lg:flex-row">
      {/* Vertical settings navigation */}
      <aside className="w-full shrink-0 lg:w-56">
        <nav
          aria-label="Settings sections"
          className="flex flex-row gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1.5 shadow-soft lg:flex-col"
        >
          {SETTINGS_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={cn(
                  'flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-13 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active
                    ? 'bg-brand-soft font-semibold text-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon
                  className={cn('h-4 w-4 shrink-0', active ? 'text-brand' : 'text-muted-foreground')}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Active section content */}
      <div className="min-w-0 flex-1">
        {activeTab === 'general' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold text-foreground">Appearance</h2>
                <p className="text-xs text-muted-foreground">
                  Choose Light, Dark, or follow your operating system theme.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-lg border border-border bg-background/40 p-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">Theme Mode</p>
                    <p className="text-xs text-muted-foreground">
                      Applies immediately across all screens and charts.
                    </p>
                  </div>
                  <ThemeToggle />
                </div>

                <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background/40 p-3">
                  <div>
                    <label
                      htmlFor="color-rows-by-status-toggle"
                      className="text-sm font-medium text-foreground"
                    >
                      Color rows by order status
                    </label>
                    <p className="text-xs text-muted-foreground">
                      Tints each order row by its status. The status badge always stays visible.
                    </p>
                  </div>
                  <button
                    id="color-rows-by-status-toggle"
                    type="button"
                    role="switch"
                    aria-checked={colorRowsByStatus}
                    aria-label="Color rows by order status"
                    onClick={() => setColorRowsByStatus(!colorRowsByStatus)}
                    className={cn(
                      'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      colorRowsByStatus ? 'bg-brand' : 'bg-input',
                    )}
                  >
                    <span
                      className={cn(
                        'pointer-events-none block h-4 w-4 rounded-full bg-white shadow-sm transition-transform',
                        colorRowsByStatus ? 'translate-x-4' : 'translate-x-0.5',
                      )}
                    />
                  </button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <RefreshCw className="h-4 w-4 text-brand" />
                  <h2 className="text-base font-semibold text-foreground">
                    Synchronization &amp; Defaults
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  Configure automatic background refresh and default order priority.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">Auto-Refresh Polling</p>
                    <p className="text-xs text-muted-foreground">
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
                    className="h-4 w-4 rounded border-border accent-brand"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-xs font-semibold text-muted-foreground">
                      Refresh Interval
                    </label>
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
                    <label className="text-xs font-semibold text-muted-foreground">
                      Default Order Priority
                    </label>
                    <Select
                      aria-label="Default order priority"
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
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'business' && (
          <Card className="max-w-2xl">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-brand" />
                <h2 className="text-base font-semibold text-foreground">Company Profile</h2>
              </div>
              <p className="text-xs text-muted-foreground">
                Shown in the sidebar, header, PIN lock screen, and report exports.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={(e) => void handleProfileSubmit(e)} className="space-y-3">
                <div>
                  <label
                    htmlFor="company-name-input"
                    className="text-xs font-semibold text-muted-foreground"
                  >
                    Company / Store Name <span className="text-destructive">*</span>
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

              <div className="border-t border-border pt-4">
                <p className="text-xs font-semibold text-foreground">Company Logo</p>
                <p className="text-xs text-muted-foreground">PNG or JPG, max 2 MB.</p>

                <div className="mt-3 flex items-center gap-4">
                  {profile.logoDataUrl ? (
                    <img
                      src={profile.logoDataUrl}
                      alt={companyName || 'Company logo'}
                      className="h-14 w-14 rounded-lg border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-brand text-lg font-bold text-brand-foreground">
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
                      {uploadingLogo
                        ? 'Uploading...'
                        : profile.logoDataUrl
                          ? 'Change Logo'
                          : 'Upload Logo'}
                    </Button>
                    {profile.logoDataUrl && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingLogo || !dbConnected}
                        onClick={() => void handleRemoveLogo()}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {activeTab === 'finance' && (
          <FinanceSettingsView
            runtimeConfig={runtimeConfig}
            onToast={(type, title, description) => onToast(type, title, description)}
          />
        )}

        {activeTab === 'locations' && onAddLocation && onToggleLocationActive && (
          <LocationManagementView
            locations={locations}
            onAddLocation={onAddLocation}
            onToggleActive={onToggleLocationActive}
          />
        )}

        {activeTab === 'security' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-brand" />
                  <h2 className="text-base font-semibold text-foreground">
                    Startup Security &amp; PIN Lock
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  Protect confidential customer phone numbers and addresses on startup.
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">Require PIN on Startup</p>
                    <p className="text-xs text-muted-foreground">
                      Salted scrypt hash encrypted via Windows Credential Manager / macOS Keychain.
                      {window.privateProfitAPI ? ' Always enforced in desktop mode.' : ''}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Require PIN on startup"
                    checked={window.privateProfitAPI ? true : settings.pinLockEnabled}
                    disabled={Boolean(window.privateProfitAPI)}
                    onChange={(e) =>
                      onUpdateSettings({ ...settings, pinLockEnabled: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-border accent-brand disabled:opacity-60"
                  />
                </div>

                {window.privateProfitAPI && (
                  <form
                    onSubmit={(e) => void handlePinChangeSubmit(e)}
                    className="space-y-2 rounded-lg border border-border p-3"
                  >
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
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
                    {pinMsg && <p className="text-xs text-muted-foreground">{pinMsg}</p>}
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
                  <HardDriveDownload className="h-4 w-4 text-foreground" />
                  <h2 className="text-base font-semibold text-foreground">Data &amp; Backup</h2>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs leading-relaxed text-muted-foreground">
                <p>
                  All orders, products, suppliers, and finance records are stored locally in your
                  database (<code>privateprofit.db</code>). Save a backup copy regularly to a safe folder or
                  external drive.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => void handleBackupNow()}
                    disabled={!dbConnected || backingUpDb || !window.privateProfitAPI?.selectBackupSavePath}
                  >
                    <HardDriveDownload className="h-4 w-4" />
                    {backingUpDb ? 'Backing up...' : 'Backup now'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handlePickRestoreFile()}
                    disabled={
                      !dbConnected ||
                      inspectingBackup ||
                      restoringDb ||
                      !window.privateProfitAPI?.selectRestoreFile ||
                      !onInspectRestoreBackup ||
                      !onRestoreDatabase
                    }
                  >
                    <RotateCcw className="h-4 w-4" />
                    {inspectingBackup ? 'Checking backup...' : 'Restore from backup'}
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
                <div className="rounded-lg border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
                  <p className="font-semibold text-foreground">Restore from backup</p>
                  <p className="mt-1">
                    To restore a <code>.db</code> backup: close {APP_NAME} completely, replace{' '}
                    <code>privateprofit.db</code> in your app data folder with your backup file (and delete any{' '}
                    <code>privateprofit.db-wal</code> or <code>privateprofit.db-shm</code> files if present), then reopen{' '}
                    {APP_NAME}.
                  </p>
                </div>
                <p className="font-medium text-foreground">
                  Note: Raw uploaded Excel / CSV / .numbers files are never stored in the database.
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {activeTab === 'about' && (
          <div className="max-w-2xl">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-bold text-foreground">{APP_NAME}</h2>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Version v{version} &middot; by {APP_SELLER_BRAND}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-1.5">
                    <img
                      src={kanibizLogo}
                      alt={APP_SELLER_BRAND}
                      className="h-6 w-6 rounded object-cover"
                    />
                    <span className="text-xs font-semibold text-foreground">{APP_SELLER_BRAND}</span>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-5 text-sm text-muted-foreground">
                <p className="leading-relaxed">
                  PrivateProfit is a simple order management app for small businesses. Import orders
                  from Excel or lead forms, confirm with customers, dispatch, track returns and stock,
                  record income, expenses and ad spend, and see your profit, all offline on your own
                  computer. Your data stays on your machine.
                </p>

                <div className="space-y-2.5 rounded-lg border border-border bg-muted/50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Support &amp; Contact
                  </p>
                  <div className="flex flex-wrap gap-4 text-sm">
                    <a
                      href="tel:0775397531"
                      className="inline-flex items-center gap-2 font-medium text-brand hover:underline"
                    >
                      <Phone className="h-4 w-4" />
                      0775397531
                    </a>
                    <a
                      href="mailto:kanishkatharuka500@gmail.com"
                      className="inline-flex items-center gap-2 font-medium text-brand hover:underline"
                    >
                      <Mail className="h-4 w-4" />
                      kanishkatharuka500@gmail.com
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                  <p className="text-xs text-muted-foreground">
                    Keep a regular backup of your local database on an external drive or cloud folder.
                  </p>
                  <Button
                    size="sm"
                    onClick={() => void handleBackupNow()}
                    disabled={!dbConnected || backingUpDb || !window.privateProfitAPI?.selectBackupSavePath}
                  >
                    <HardDriveDownload className="h-4 w-4" />
                    {backingUpDb ? 'Backing up...' : 'Backup now'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      <Dialog
        open={Boolean(restorePreview)}
        onClose={closeRestoreDialog}
        title="Restore Database from Backup"
        description="This will replace your current local database with the selected backup."
        maxWidthClass="max-w-md"
      >
        {restorePreview && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg border border-warning-border bg-warning-soft p-3 text-foreground">
              <p className="font-semibold">All current data will be replaced</p>
              <p className="mt-1 text-muted-foreground">
                A safety backup of your current database will be saved automatically in your app data{' '}
                <code>backups</code> folder before restoring.
              </p>
            </div>

            <div className="space-y-1.5 rounded-lg border border-border bg-muted/50 p-3 text-muted-foreground">
              <div className="flex justify-between gap-2">
                <span>File</span>
                <span className="truncate font-medium text-foreground">{restorePreview.fileName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Size</span>
                <span className="font-medium tabular-nums text-foreground">
                  {(restorePreview.fileSizeBytes / 1024).toFixed(1)} KB
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Modified</span>
                <span className="font-medium tabular-nums text-foreground">
                  {formatDateTime(restorePreview.modifiedAt)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Orders / Products</span>
                <span className="font-medium tabular-nums text-foreground">
                  {restorePreview.ordersCount} orders &middot; {restorePreview.productsCount} products
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Latest order date</span>
                <span className="font-medium tabular-nums text-foreground">
                  {restorePreview.latestOrderDate
                    ? formatDateTime(restorePreview.latestOrderDate)
                    : 'None'}
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="restore-confirm-input"
                className="block text-xs font-medium text-muted-foreground"
              >
                Type <span className="font-mono font-semibold text-foreground">RESTORE</span> to confirm
              </label>
              <Input
                id="restore-confirm-input"
                value={restoreConfirmText}
                onChange={(e) => setRestoreConfirmText(e.target.value)}
                placeholder="RESTORE"
                className="mt-1 font-mono"
                autoComplete="off"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={restoringDb}
                onClick={() => {
                  setRestoreCandidatePath(null);
                  setRestorePreview(null);
                  setRestoreConfirmText('');
                }}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={restoringDb || restoreConfirmText.trim() !== 'RESTORE'}
                onClick={() => void handleConfirmRestore()}
              >
                {restoringDb ? 'Restoring...' : 'Restore Database'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
