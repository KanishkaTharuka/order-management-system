import { FormEvent, useState } from 'react';
import { APP_NAME } from '@privateprofit/shared';
import { AlertCircle, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/FormControls';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { loadCachedProfile } from '@/services/apiClient';

interface PinLockScreenProps {
  mode: 'unlock' | 'setup';
  storageProtected: boolean;
  onUnlock: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  onSetupPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  isBrowserPreview?: boolean;
}

export function PinLockScreen({
  mode,
  storageProtected,
  onUnlock,
  onSetupPin,
  isBrowserPreview = false,
}: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const cachedProfile = loadCachedProfile();
  const displayTitle = cachedProfile.companyName.trim() || APP_NAME;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = pin.trim();
    if (!/^\d{4,8}$/.test(trimmed)) {
      setError('Enter a 4 to 8 digit numeric PIN.');
      return;
    }

    if (mode === 'setup' && trimmed !== confirmPin.trim()) {
      setError('PINs do not match.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const result =
        mode === 'setup' ? await onSetupPin(trimmed) : await onUnlock(trimmed);
      if (!result.ok) {
        setError(result.error ?? 'Incorrect PIN. Please try again.');
        setPin('');
        setConfirmPin('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
      <div className="absolute right-5 top-5">
        <ThemeToggle compact />
      </div>

      <Card className="w-full max-w-[400px] shadow-popover">
        <CardContent className="p-8">
          {cachedProfile.logoDataUrl ? (
            <img
              src={cachedProfile.logoDataUrl}
              alt={displayTitle}
              className="mx-auto h-12 w-12 rounded-xl border border-border object-cover"
            />
          ) : (
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-brand-border bg-brand-soft text-brand">
              {mode === 'setup' ? <KeyRound className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
          )}

          <h1 className="mt-4 text-center text-xl font-semibold tracking-tight text-foreground">
            {displayTitle}
          </h1>
          {cachedProfile.companyName.trim() && (
            <p className="mt-0.5 text-center text-xs font-medium text-muted-foreground">
              {APP_NAME}
            </p>
          )}
          <p className="mt-2 text-center text-13 text-muted-foreground">
            {mode === 'setup'
              ? 'Create a 4–8 digit startup PIN to protect customer records on this computer.'
              : 'Enter your security PIN to access customer order records.'}
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="privateprofit-pin-input"
                className="block text-xs font-medium text-muted-foreground"
              >
                {mode === 'setup' ? 'Create App PIN' : 'App PIN'}
              </label>
              <Input
                id="privateprofit-pin-input"
                type="password"
                inputMode="numeric"
                autoFocus
                maxLength={8}
                placeholder="••••"
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  setError(null);
                }}
                className="mt-1.5 h-10 text-center text-lg tracking-[0.4em] tabular-nums"
              />
            </div>

            {mode === 'setup' && (
              <div>
                <label
                  htmlFor="privateprofit-pin-confirm-input"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  Confirm App PIN
                </label>
                <Input
                  id="privateprofit-pin-confirm-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="••••"
                  value={confirmPin}
                  onChange={(e) => {
                    setConfirmPin(e.target.value);
                    setError(null);
                  }}
                  className="mt-1.5 h-10 text-center text-lg tracking-[0.4em] tabular-nums"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-lg border border-destructive-border bg-destructive-soft px-3 py-2 text-xs text-destructive"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button type="submit" className="w-full" size="lg" loading={submitting}>
              <ShieldCheck className="h-4 w-4" />
              {mode === 'setup' ? 'Save PIN & Continue' : 'Unlock Workspace'}
            </Button>
          </form>

          {isBrowserPreview ? (
            <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
              Browser localhost preview mode (PIN:{' '}
              <span className="font-mono font-semibold">1234</span>). Desktop mode uses OS Keychain /
              Credential Manager.
            </p>
          ) : (
            <p className="mt-5 text-center text-[11px] text-muted-foreground">
              {storageProtected
                ? 'Protected with salted scrypt hash & OS credential encryption.'
                : 'Protected with salted scrypt hash.'}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
