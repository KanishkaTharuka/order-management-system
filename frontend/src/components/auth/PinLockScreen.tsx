import { FormEvent, useState } from 'react';
import { APP_NAME } from '@toms/shared';
import { AlertCircle, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/FormControls';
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
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <Card className="w-full max-w-md shadow-lg">
        <CardContent className="p-8">
          {cachedProfile.logoDataUrl ? (
            <img
              src={cachedProfile.logoDataUrl}
              alt={displayTitle}
              className="mx-auto h-14 w-14 rounded-xl border border-slate-200 object-cover"
            />
          ) : (
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600">
              {mode === 'setup' ? <KeyRound className="h-6 w-6" /> : <Lock className="h-6 w-6" />}
            </div>
          )}
          <h1 className="mt-4 text-center text-xl font-bold text-slate-900">{displayTitle}</h1>
          {cachedProfile.companyName.trim() && (
            <p className="text-center text-xs font-medium text-slate-400">{APP_NAME}</p>
          )}
          <p className="mt-1 text-center text-sm text-slate-600">
            {mode === 'setup'
              ? 'Create a 4–8 digit startup PIN to protect customer records on this computer.'
              : 'Enter your security PIN to access customer order records.'}
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="toms-pin-input"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                {mode === 'setup' ? 'Create App PIN' : 'App PIN'}
              </label>
              <Input
                id="toms-pin-input"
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
                className="mt-1.5 text-center text-lg tracking-[0.4em]"
              />
            </div>

            {mode === 'setup' && (
              <div>
                <label
                  htmlFor="toms-pin-confirm-input"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Confirm App PIN
                </label>
                <Input
                  id="toms-pin-confirm-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="••••"
                  value={confirmPin}
                  onChange={(e) => {
                    setConfirmPin(e.target.value);
                    setError(null);
                  }}
                  className="mt-1.5 text-center text-lg tracking-[0.4em]"
                />
              </div>
            )}

            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button type="submit" className="w-full" size="lg" disabled={submitting}>
              <ShieldCheck className="h-4 w-4" />
              {mode === 'setup' ? 'Save PIN & Continue' : 'Unlock Workspace'}
            </Button>
          </form>

          {isBrowserPreview ? (
            <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs text-amber-800">
              Browser localhost preview mode (PIN: <span className="font-mono font-bold">1234</span>
              ). Desktop Electron mode uses OS Keychain / Credential Manager.
            </p>
          ) : (
            <p className="mt-5 text-center text-[11px] text-slate-500">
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
