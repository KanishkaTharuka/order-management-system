import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarRange, Megaphone, Pause, Pencil, Play, Plus, Save, Trash2 } from 'lucide-react';
import {
  AdCampaignBudgetRecord,
  AdSpendRuleRecord,
  DesktopRuntimeConfig,
  FinanceEntryRecord,
} from '@privateprofit/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { Input, Textarea } from '@/components/ui/FormControls';
import {
  createAdCampaignApi,
  deleteFinanceEntryApi,
  fetchAdCampaignsApi,
  fetchAdSpendRuleApi,
  fetchFinanceEntriesApi,
  getRuntimeConfig,
  saveAdSpendRuleApi,
  updateAdCampaignApi,
  updateFinanceEntryApi,
} from '@/services/apiClient';
import { formatCurrencyLKR } from '@/utils/formatters';

function getTodayColombo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
}

function countDaysInclusive(fromDate: string, toDate: string): number {
  const [y1, m1, d1] = fromDate.split('-').map(Number);
  const [y2, m2, d2] = toDate.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  if (t2 < t1) return 0;
  return Math.floor((t2 - t1) / (24 * 60 * 60 * 1000)) + 1;
}

const adRuleFormSchema = z.object({
  dailyAmountLkr: z
    .string()
    .trim()
    .min(1, 'Daily amount is required')
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0, {
      message: 'Amount must be >= 0 (max 2 decimals)',
    }),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date is required'),
  isActive: z.boolean(),
  note: z.string().trim().max(500).optional(),
});

type AdRuleFormValues = z.infer<typeof adRuleFormSchema>;

const adEntryEditSchema = z.object({
  amountLkr: z
    .string()
    .trim()
    .min(1, 'Amount is required')
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) > 0, {
      message: 'Amount must be > 0 (max 2 decimals)',
    }),
  note: z.string().trim().max(500).optional(),
});

type AdEntryEditValues = z.infer<typeof adEntryEditSchema>;

const adCampaignFormSchema = z.object({
  campaignName: z
    .string()
    .trim()
    .min(1, 'Campaign name is required')
    .max(120, 'Campaign name is too long'),
  totalBudgetLkr: z
    .string()
    .trim()
    .min(1, 'Total budget is required')
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) > 0, {
      message: 'Total budget must be > 0 (max 2 decimals)',
    }),
  days: z
    .string()
    .trim()
    .min(1, 'Days is required')
    .refine((val) => /^\d+$/.test(val) && Number(val) >= 1, {
      message: 'Days must be a whole number >= 1',
    }),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Start date is required'),
  isActive: z.boolean(),
  note: z.string().trim().max(500).optional(),
});

type AdCampaignFormValues = z.infer<typeof adCampaignFormSchema>;

interface AdvertisingViewProps {
  runtimeConfig: DesktopRuntimeConfig | null;
  onToast: (type: 'success' | 'error' | 'info', title: string, description: string) => void;
}

export function AdvertisingView({ runtimeConfig, onToast }: AdvertisingViewProps) {
  const [rule, setRule] = useState<AdSpendRuleRecord | null>(null);
  const [campaigns, setCampaigns] = useState<AdCampaignBudgetRecord[]>([]);
  const [entries, setEntries] = useState<FinanceEntryRecord[]>([]);
  const [totalCents, setTotalCents] = useState(0);
  const [pendingPastValues, setPendingPastValues] = useState<{
    values: AdRuleFormValues;
    daysCount: number;
  } | null>(null);
  const [editingEntry, setEditingEntry] = useState<FinanceEntryRecord | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<FinanceEntryRecord | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AdRuleFormValues>({
    resolver: zodResolver(adRuleFormSchema),
    defaultValues: {
      dailyAmountLkr: '0.00',
      startDate: getTodayColombo(),
      isActive: false,
      note: '',
    },
  });

  const {
    register: registerEdit,
    handleSubmit: handleEditSubmit,
    reset: resetEdit,
    formState: { errors: editErrors, isSubmitting: isEditing },
  } = useForm<AdEntryEditValues>({
    resolver: zodResolver(adEntryEditSchema),
    defaultValues: { amountLkr: '', note: '' },
  });

  const {
    register: registerCampaign,
    handleSubmit: handleCampaignSubmit,
    reset: resetCampaign,
    formState: { errors: campaignErrors, isSubmitting: isSavingCampaign },
  } = useForm<AdCampaignFormValues>({
    resolver: zodResolver(adCampaignFormSchema),
    defaultValues: {
      campaignName: '',
      totalBudgetLkr: '',
      days: '7',
      startDate: getTodayColombo(),
      isActive: true,
      note: '',
    },
  });

  const loadData = useCallback(async () => {
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const [ruleRes, campaignsRes, entriesRes] = await Promise.all([
        fetchAdSpendRuleApi(cfg),
        fetchAdCampaignsApi(cfg),
        fetchFinanceEntriesApi(cfg, {
          type: 'EXPENSE',
          source: 'AD_AUTO',
          sortBy: 'NEWEST',
          page: 1,
          limit: 100,
        }),
      ]);
      setRule(ruleRes);
      setCampaigns(campaignsRes);
      reset({
        dailyAmountLkr: (ruleRes.dailyAmountCents / 100).toFixed(2),
        startDate: ruleRes.startDate,
        isActive: ruleRes.isActive,
        note: ruleRes.note ?? '',
      });
      setEntries(entriesRes.items);
      setTotalCents(entriesRes.filteredTotalCents);
    } catch (err) {
      onToast(
        'error',
        'Failed to load advertising data',
        err instanceof Error ? err.message : 'Unable to fetch ad spend rule.',
      );
    }
  }, [runtimeConfig, reset, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const commitRuleSave = async (values: AdRuleFormValues) => {
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const saved = await saveAdSpendRuleApi(cfg, {
        dailyAmountCents: Math.round(Number(values.dailyAmountLkr) * 100),
        startDate: values.startDate,
        isActive: values.isActive,
        note: values.note?.trim() ?? '',
      });
      setPendingPastValues(null);
      await loadData();
      onToast(
        'success',
        'Ad spend rule saved',
        saved.createdCount && saved.createdCount > 0
          ? `Created ${saved.createdCount} daily ad expense entry(ies).`
          : 'Daily ad spend settings updated.',
      );
    } catch (err) {
      onToast(
        'error',
        'Save failed',
        err instanceof Error ? err.message : 'Unable to save ad spend rule.',
      );
    }
  };

  const onRuleSubmit = async (values: AdRuleFormValues) => {
    const today = getTodayColombo();
    const dailyCents = Math.round(Number(values.dailyAmountLkr) * 100);
    const isStartInPast = values.startDate < today;
    const startChangedOrNew = !rule || values.startDate !== rule.startDate || rule.lastGeneratedDate === null;

    if (values.isActive && dailyCents > 0 && isStartInPast && startChangedOrNew) {
      const daysCount = countDaysInclusive(values.startDate, today);
      setPendingPastValues({ values, daysCount });
      return;
    }

    await commitRuleSave(values);
  };

  const onEditEntrySubmit = async (values: AdEntryEditValues) => {
    if (!editingEntry) return;
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await updateFinanceEntryApi(cfg, editingEntry.id, {
        amountCents: Math.round(Number(values.amountLkr) * 100),
        note: values.note?.trim() ?? '',
      });
      setEditingEntry(null);
      await loadData();
      onToast('success', 'Ad entry updated', 'Changes saved.');
    } catch (err) {
      onToast(
        'error',
        'Update failed',
        err instanceof Error ? err.message : 'Unable to update ad entry.',
      );
    }
  };

  const onCampaignSubmit = async (values: AdCampaignFormValues) => {
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const saved = await createAdCampaignApi(cfg, {
        campaignName: values.campaignName.trim(),
        totalBudgetCents: Math.round(Number(values.totalBudgetLkr) * 100),
        days: Number.parseInt(values.days, 10),
        startDate: values.startDate,
        isActive: values.isActive,
        note: values.note?.trim() ?? '',
      });
      resetCampaign({
        campaignName: '',
        totalBudgetLkr: '',
        days: '7',
        startDate: getTodayColombo(),
        isActive: true,
        note: '',
      });
      await loadData();
      onToast(
        'success',
        'Campaign budget saved',
        saved.createdCount && saved.createdCount > 0
          ? `Created ${saved.createdCount} campaign ad expense entry(ies).`
          : `Campaign "${saved.campaignName}" saved.`,
      );
    } catch (err) {
      onToast(
        'error',
        'Campaign save failed',
        err instanceof Error ? err.message : 'Unable to save campaign budget.',
      );
    }
  };

  const toggleCampaignActive = async (campaign: AdCampaignBudgetRecord) => {
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await updateAdCampaignApi(cfg, campaign.id, {
        campaignName: campaign.campaignName,
        totalBudgetCents: campaign.totalBudgetCents,
        days: campaign.days,
        startDate: campaign.startDate,
        isActive: !campaign.isActive,
        note: campaign.note ?? '',
      });
      await loadData();
      onToast(
        'success',
        campaign.isActive ? 'Campaign paused' : 'Campaign resumed',
        `"${campaign.campaignName}" is now ${campaign.isActive ? 'paused' : 'active'}.`,
      );
    } catch (err) {
      onToast(
        'error',
        'Update failed',
        err instanceof Error ? err.message : 'Unable to update campaign.',
      );
    }
  };

  const confirmDeleteEntry = async () => {
    if (!deletingEntry) return;
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await deleteFinanceEntryApi(cfg, deletingEntry.id);
      setDeletingEntry(null);
      await loadData();
      onToast('success', 'Ad entry deleted', 'It will not be re-created automatically.');
    } catch (err) {
      onToast(
        'error',
        'Delete failed',
        err instanceof Error ? err.message : 'Unable to delete ad entry.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-brand" />
                <h2 className="text-base font-semibold text-foreground">Daily Ad Spend Rule</h2>
              </div>
              {rule && (
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                    rule.isActive
                      ? 'border-success-border bg-success-soft text-success'
                      : 'border-border bg-muted text-muted-foreground'
                  }`}
                >
                  {rule.isActive ? 'Active' : 'Inactive'}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Automatically records one daily Ads expense entry in Asia/Colombo. Changing the amount only
              affects future days; pausing skips days without backfilling.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onRuleSubmit)} className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ad-daily-amount" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Daily Amount (LKR)
                </label>
                <Input id="ad-daily-amount" {...register('dailyAmountLkr')} inputMode="decimal" className="tabular-nums" />
                {errors.dailyAmountLkr && (
                  <p className="mt-1 text-xs text-destructive">{errors.dailyAmountLkr.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="ad-start-date" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Start Date
                </label>
                <Input id="ad-start-date" type="date" {...register('startDate')} className="tabular-nums" />
                {errors.startDate && (
                  <p className="mt-1 text-xs text-destructive">{errors.startDate.message}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="ad-note" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Note (optional)
                </label>
                <Input id="ad-note" {...register('note')} placeholder="e.g., Daily social media ads" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3 sm:col-span-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
                  <input
                    type="checkbox"
                    {...register('isActive')}
                    className="h-4 w-4 rounded border-border accent-brand"
                  />
                  Active (Auto-generate daily)
                </label>

                <Button type="submit" variant="primary" loading={isSubmitting}>
                  <Save className="h-4 w-4 shrink-0" />
                  <span>{isSubmitting ? 'Saving...' : 'Save Rule'}</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarRange className="h-4 w-4 text-success" />
                <h2 className="text-base font-semibold text-foreground">Campaign Budget</h2>
              </div>
              {campaigns.length > 0 && (
                <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                  {campaigns.filter((c) => c.isActive).length} active
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Split a total campaign budget across a fixed number of days. Remainder cents are added on
              the final day and the campaign stops automatically.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCampaignSubmit(onCampaignSubmit)} className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="campaign-name" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Campaign Name
                </label>
                <Input
                  id="campaign-name"
                  {...registerCampaign('campaignName')}
                  placeholder="e.g., Avurudu Sale"
                />
                {campaignErrors.campaignName && (
                  <p className="mt-1 text-xs text-destructive">{campaignErrors.campaignName.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="campaign-budget" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Total Budget (LKR)
                </label>
                <Input
                  id="campaign-budget"
                  {...registerCampaign('totalBudgetLkr')}
                  inputMode="decimal"
                  placeholder="e.g., 10000.00"
                  className="tabular-nums"
                />
                {campaignErrors.totalBudgetLkr && (
                  <p className="mt-1 text-xs text-destructive">{campaignErrors.totalBudgetLkr.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="campaign-days" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Number of Days
                </label>
                <Input id="campaign-days" {...registerCampaign('days')} inputMode="numeric" className="tabular-nums" />
                {campaignErrors.days && (
                  <p className="mt-1 text-xs text-destructive">{campaignErrors.days.message}</p>
                )}
              </div>

              <div>
                <label htmlFor="campaign-start-date" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Start Date
                </label>
                <Input id="campaign-start-date" type="date" {...registerCampaign('startDate')} className="tabular-nums" />
                {campaignErrors.startDate && (
                  <p className="mt-1 text-xs text-destructive">{campaignErrors.startDate.message}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="campaign-note" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                  Note (optional)
                </label>
                <Input id="campaign-note" {...registerCampaign('note')} placeholder="e.g., Weekend campaign boost" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3 sm:col-span-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
                  <input
                    type="checkbox"
                    {...registerCampaign('isActive')}
                    className="h-4 w-4 rounded border-border accent-brand"
                  />
                  Active
                </label>

                <Button type="submit" variant="primary" loading={isSavingCampaign}>
                  <Plus className="h-4 w-4 shrink-0" />
                  <span>{isSavingCampaign ? 'Creating...' : 'Add Campaign'}</span>
                </Button>
              </div>
            </form>

            {campaigns.length > 0 && (
              <div className="divide-y divide-border/70 rounded-lg border border-border bg-background/40">
                {campaigns.map((c) => {
                  const isCompleted =
                    c.lastGeneratedDate !== null && c.lastGeneratedDate >= c.endDate;
                  const dailyLkr = c.days > 0 ? c.totalBudgetCents / 100 / c.days : 0;
                  return (
                    <div key={c.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">{c.campaignName}</p>
                        <p className="text-muted-foreground tabular-nums">
                          {formatCurrencyLKR(c.totalBudgetCents / 100)} ({formatCurrencyLKR(dailyLkr)}/day · {c.days}d) · {c.startDate} to {c.endDate}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 font-medium ${
                            isCompleted
                              ? 'border-border bg-muted text-muted-foreground'
                              : c.isActive
                                ? 'border-success-border bg-success-soft text-success'
                                : 'border-warning-border bg-warning-soft text-warning'
                          }`}
                        >
                          {isCompleted ? 'Completed' : c.isActive ? 'Active' : 'Paused'}
                        </span>
                        {!isCompleted && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void toggleCampaignActive(c)}
                          >
                            {c.isActive ? (
                              <>
                                <Pause className="h-3 w-3" />
                                Pause
                              </>
                            ) : (
                              <>
                                <Play className="h-3 w-3" />
                                Resume
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-foreground tabular-nums">
            Generated Ad Spend Entries ({entries.length})
          </h2>
          <span className="rounded-md border border-brand-border bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand tabular-nums">
            Total: {formatCurrencyLKR(totalCents / 100)}
          </span>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[calc(100vh-360px)] min-h-[220px] overflow-auto">
            <table className="w-full border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Campaign / Source</th>
                <th className="px-4 py-3">Note</th>
                <th className="px-4 py-3 text-right">Amount (LKR)</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    No automatic ad spend entries yet.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-muted/50">
                    <td className="px-4 py-2.5 text-muted-foreground tabular-nums">{entry.date}</td>
                    <td className="px-4 py-2.5">
                      {entry.campaignName ? (
                        <span className="inline-flex rounded-md border border-success-border bg-success-soft px-2 py-0.5 text-xs font-medium text-success">
                          {entry.campaignName}
                        </span>
                      ) : (
                        <span className="inline-flex rounded-md border border-brand-border bg-brand-soft px-2 py-0.5 text-xs font-medium text-brand">
                          Daily Rule
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{entry.note || '—'}</td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums text-foreground">
                      {formatCurrencyLKR(entry.amountCents / 100)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setEditingEntry(entry);
                            resetEdit({
                              amountLkr: (entry.amountCents / 100).toFixed(2),
                              note: entry.note ?? '',
                            });
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDeletingEntry(entry)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(pendingPastValues)}
        onClose={() => setPendingPastValues(null)}
        title="Confirm Past Start Date"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Choosing this past start date will create{' '}
            <span className="font-semibold text-foreground tabular-nums">
              {pendingPastValues?.daysCount}
            </span>{' '}
            daily ad expense {pendingPastValues?.daysCount === 1 ? 'entry' : 'entries'} up to today.
            Continue?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingPastValues(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (pendingPastValues) void commitRuleSave(pendingPastValues.values);
              }}
            >
              Confirm &amp; Create
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        title="Edit Ad Entry"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleEditSubmit(onEditEntrySubmit)} className="space-y-4">
          <div>
            <label htmlFor="edit-ad-amount" className="mb-1 block text-xs font-medium text-muted-foreground">
              Amount (LKR)
            </label>
            <Input id="edit-ad-amount" {...registerEdit('amountLkr')} inputMode="decimal" className="tabular-nums" />
            {editErrors.amountLkr && (
              <p className="mt-1 text-xs text-destructive">{editErrors.amountLkr.message}</p>
            )}
          </div>
          <div>
            <label htmlFor="edit-ad-note" className="mb-1 block text-xs font-medium text-muted-foreground">
              Note
            </label>
            <Textarea id="edit-ad-note" {...registerEdit('note')} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditingEntry(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isEditing}>
              {isEditing ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deletingEntry)}
        onClose={() => setDeletingEntry(null)}
        title="Delete Ad Entry"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Delete the ad entry for {deletingEntry?.date}? It will not be re-created automatically.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeletingEntry(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void confirmDeleteEntry()}>
              Delete
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
