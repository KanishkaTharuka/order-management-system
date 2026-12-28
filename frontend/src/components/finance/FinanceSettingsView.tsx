import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Save, SlidersHorizontal } from 'lucide-react';
import { DesktopRuntimeConfig } from '@privateprofit/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/FormControls';
import {
  fetchFinanceSettingsApi,
  getRuntimeConfig,
  saveFinanceSettingsApi,
} from '@/services/apiClient';

const settingsFormSchema = z.object({
  packagingCostLkr: z
    .string()
    .trim()
    .min(1, 'Packaging cost is required')
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0, {
      message: 'Packaging cost must be >= 0 (max 2 decimals)',
    }),
  shippingFeeLkr: z
    .string()
    .trim()
    .min(1, 'Shipping fee is required')
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0, {
      message: 'Shipping fee must be >= 0 (max 2 decimals)',
    }),
  lowStockThreshold: z
    .string()
    .trim()
    .min(1, 'Low stock alert level is required')
    .refine((val) => /^\d+$/.test(val) && Number(val) >= 0, {
      message: 'Low stock alert level must be an integer >= 0',
    }),
});

type SettingsFormValues = z.infer<typeof settingsFormSchema>;

interface FinanceSettingsViewProps {
  runtimeConfig: DesktopRuntimeConfig | null;
  onToast: (type: 'success' | 'error' | 'info', title: string, description: string) => void;
}

export function FinanceSettingsView({ runtimeConfig, onToast }: FinanceSettingsViewProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsFormSchema),
    defaultValues: {
      packagingCostLkr: '0.00',
      shippingFeeLkr: '0.00',
      lowStockThreshold: '5',
    },
  });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const cfg = runtimeConfig ?? (await getRuntimeConfig());
        const data = await fetchFinanceSettingsApi(cfg);
        if (!active) return;
        reset({
          packagingCostLkr: (data.packagingCostCents / 100).toFixed(2),
          shippingFeeLkr: (data.shippingFeeCents / 100).toFixed(2),
          lowStockThreshold: String(data.lowStockThreshold ?? 5),
        });
      } catch (err) {
        if (!active) return;
        onToast(
          'error',
          'Failed to load finance settings',
          err instanceof Error ? err.message : 'Unable to fetch finance settings.',
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [runtimeConfig, reset, onToast]);

  const onSubmit = async (values: SettingsFormValues) => {
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await saveFinanceSettingsApi(cfg, {
        packagingCostCents: Math.round(Number(values.packagingCostLkr) * 100),
        shippingFeeCents: Math.round(Number(values.shippingFeeLkr) * 100),
        lowStockThreshold: Number(values.lowStockThreshold),
      });
      onToast(
        'success',
        'Finance settings saved',
        'New defaults will apply to future dispatched orders only.',
      );
    } catch (err) {
      onToast(
        'error',
        'Save failed',
        err instanceof Error ? err.message : 'Unable to save finance settings.',
      );
    }
  };

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 text-brand" />
          <h2 className="text-base font-semibold text-foreground">Default Per-Order Costs</h2>
        </div>
        <p className="text-xs text-muted-foreground">
          Used automatically when orders become DISPATCHED (Step 4). Changing these values never
          affects past entries.
        </p>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label htmlFor="packaging-cost" className="mb-1 block text-xs font-medium text-muted-foreground">
              Packaging Cost per Order (LKR)
            </label>
            <Input id="packaging-cost" {...register('packagingCostLkr')} inputMode="decimal" className="tabular-nums" />
            {errors.packagingCostLkr && (
              <p className="mt-1 text-xs text-destructive">{errors.packagingCostLkr.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="shipping-fee" className="mb-1 block text-xs font-medium text-muted-foreground">
              Customer Shipping Fee / Courier Cost (LKR)
            </label>
            <Input id="shipping-fee" {...register('shippingFeeLkr')} inputMode="decimal" className="tabular-nums" />
            {errors.shippingFeeLkr && (
              <p className="mt-1 text-xs text-destructive">{errors.shippingFeeLkr.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="low-stock-threshold" className="mb-1 block text-xs font-medium text-muted-foreground">
              Low stock alert level
            </label>
            <Input
              id="low-stock-threshold"
              {...register('lowStockThreshold')}
              inputMode="numeric"
              className="tabular-nums"
            />
            {errors.lowStockThreshold && (
              <p className="mt-1 text-xs text-destructive">{errors.lowStockThreshold.message}</p>
            )}
          </div>

          <Button type="submit" disabled={isSubmitting}>
            <Save className="h-4 w-4" />
            {isSubmitting ? 'Saving...' : 'Save Finance Settings'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
