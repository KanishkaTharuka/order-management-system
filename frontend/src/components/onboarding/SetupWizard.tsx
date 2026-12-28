import { ChangeEvent, FormEvent, useRef, useState } from 'react';
import { APP_NAME } from '@privateprofit/shared';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  KeyRound,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/FormControls';

interface SetupWizardProps {
  needsPinSetup: boolean;
  onSetupPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  onComplete: (payload: {
    companyName: string;
    logoDataUrl: string | null;
    packagingCostCents: number;
    shippingFeeCents: number;
  }) => Promise<void>;
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

function parseLkrToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return 0;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export function SetupWizard({ needsPinSetup, onSetupPin, onComplete }: SetupWizardProps) {
  const [step, setStep] = useState<'pin' | 'company' | 'finance'>(
    needsPinSetup ? 'pin' : 'company',
  );
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [packagingCost, setPackagingCost] = useState('');
  const [shippingFee, setShippingFee] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = pin.trim();
    if (!/^\d{4,8}$/.test(trimmed)) {
      setError('Enter a 4 to 8 digit numeric PIN.');
      return;
    }
    if (trimmed !== confirmPin.trim()) {
      setError('PINs do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await onSetupPin(trimmed);
      if (!res.ok) {
        setError(res.error ?? 'Failed to save PIN.');
        return;
      }
      setStep('company');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setError('Logo must be a PNG or JPG image.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError('Logo must be 2 MB or smaller.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => setLogoDataUrl(String(reader.result ?? ''));
    reader.onerror = () => setError('Failed to read image file.');
    reader.readAsDataURL(file);
  };

  const handleCompanyNext = (e: FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) {
      setError('Company name is required.');
      return;
    }
    setError(null);
    setStep('finance');
  };

  const finishWizard = async (skipFinance: boolean) => {
    const pkgCents = skipFinance ? 0 : parseLkrToCents(packagingCost);
    const shipCents = skipFinance ? 0 : parseLkrToCents(shippingFee);
    if (pkgCents === null || shipCents === null) {
      setError('Enter valid non-negative LKR amounts (or click Skip).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onComplete({
        companyName: companyName.trim(),
        logoDataUrl,
        packagingCostCents: pkgCents,
        shippingFeeCents: shipCents,
      });
    } catch (err) {
      setError((err as Error).message || 'Failed to save setup.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <Card className="w-full max-w-lg shadow-lg">
        <CardContent className="p-8">
          <div className="mb-6 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand">
              Welcome to {APP_NAME}
            </p>
            <h1 className="mt-1 text-xl font-bold text-foreground">
              {step === 'pin' && 'Set Your Security PIN'}
              {step === 'company' && 'Your Business Profile'}
              {step === 'finance' && 'Default Order Costs'}
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              {step === 'pin' && 'Protect your customer and finance records on this computer.'}
              {step === 'company' && 'Add your business name and optional logo for reports and sidebar.'}
              {step === 'finance' &&
                'Optional: set default per-order packaging and shipping costs (LKR).'}
            </p>
          </div>

          {step === 'pin' && (
            <form onSubmit={(e) => void handlePinSubmit(e)} className="space-y-4">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground">
                  Create App PIN (4–8 digits)
                </label>
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="••••"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  className="mt-1 text-center text-lg tracking-[0.4em]"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted-foreground">Confirm PIN</label>
                <Input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="••••"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  className="mt-1 text-center text-lg tracking-[0.4em]"
                />
              </div>
              {error && (
                <div className="flex items-center gap-2 rounded-lg border border-destructive-border bg-destructive-soft px-3 py-2 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? 'Saving PIN...' : 'Continue'}
              </Button>
            </form>
          )}

          {step === 'company' && (
            <form onSubmit={handleCompanyNext} className="space-y-4">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <label
                  htmlFor="wizard-company-name"
                  className="block text-xs font-semibold text-muted-foreground"
                >
                  Company / Store Name <span className="text-destructive">*</span>
                </label>
                <Input
                  id="wizard-company-name"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="e.g., Ceylon Glow Store"
                  maxLength={120}
                  required
                  autoFocus
                  className="mt-1"
                />
              </div>

              <div className="rounded-lg border border-border bg-muted/50 p-3">
                <p className="text-xs font-semibold text-foreground">Company Logo (Optional)</p>
                <p className="text-[11px] text-muted-foreground">PNG or JPG, max 2 MB.</p>
                <div className="mt-2.5 flex items-center gap-3">
                  {logoDataUrl ? (
                    <img
                      src={logoDataUrl}
                      alt="Logo preview"
                      className="h-12 w-12 rounded-lg border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand text-base font-bold text-brand-foreground">
                      {(companyName.trim() || 'P').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={(e) => void handleLogoChange(e)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {logoDataUrl ? 'Change Logo' : 'Upload Logo'}
                  </Button>
                  {logoDataUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setLogoDataUrl(null)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      Remove
                    </Button>
                  )}
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-lg border border-destructive-border bg-destructive-soft px-3 py-2 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <Button type="submit" className="w-full">
                Continue
              </Button>
            </form>
          )}

          {step === 'finance' && (
            <div className="space-y-4">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-brand">
                <SlidersHorizontal className="h-5 w-5" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="wizard-packaging-cost"
                    className="block text-xs font-semibold text-muted-foreground"
                  >
                    Packaging Cost (LKR)
                  </label>
                  <Input
                    id="wizard-packaging-cost"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="e.g., 50.00"
                    value={packagingCost}
                    onChange={(e) => setPackagingCost(e.target.value)}
                    className="mt-1 tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="wizard-shipping-fee"
                    className="block text-xs font-semibold text-muted-foreground"
                  >
                    Shipping / Courier Fee (LKR)
                  </label>
                  <Input
                    id="wizard-shipping-fee"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="e.g., 350.00"
                    value={shippingFee}
                    onChange={(e) => setShippingFee(e.target.value)}
                    className="mt-1 tabular-nums"
                  />
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 rounded-lg border border-destructive-border bg-destructive-soft px-3 py-2 text-xs text-destructive">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void finishWizard(true)}
                  disabled={busy}
                >
                  Skip for now
                </Button>
                <Button
                  type="button"
                  onClick={() => void finishWizard(false)}
                  disabled={busy}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {busy ? 'Finishing...' : 'Finish Setup'}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
