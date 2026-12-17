import { useCallback, useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Tags,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  DesktopRuntimeConfig,
  FinanceCategoryRecord,
  FinanceEntryRecord,
  FinanceEntryType,
} from '@toms/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { Input, Select, Textarea } from '@/components/ui/FormControls';
import {
  createFinanceCategoryApi,
  createFinanceEntryApi,
  deleteFinanceEntryApi,
  fetchFinanceCategoriesApi,
  fetchFinanceEntriesApi,
  getRuntimeConfig,
  updateFinanceCategoryApi,
  updateFinanceEntryApi,
} from '@/services/apiClient';
import { formatCurrencyLKR } from '@/utils/formatters';

function getTodayColombo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(new Date());
}

const entryFormSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date is required'),
  amountLkr: z
    .string()
    .trim()
    .min(1, 'Amount is required')
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) > 0, {
      message: 'Amount must be > 0 (max 2 decimals)',
    }),
  category: z.string().min(1, 'Category is required'),
  note: z.string().trim().max(500).optional(),
});

type EntryFormValues = z.infer<typeof entryFormSchema>;

interface FinanceEntriesViewProps {
  type: FinanceEntryType;
  runtimeConfig: DesktopRuntimeConfig | null;
  onToast: (type: 'success' | 'error' | 'info', title: string, description: string) => void;
}

export function FinanceEntriesView({
  type,
  runtimeConfig,
  onToast,
}: FinanceEntriesViewProps) {
  const label = type === 'INCOME' ? 'Income' : 'Expense';
  const pluralLabel = type === 'INCOME' ? 'Income Entries' : 'Expenses';

  const [categories, setCategories] = useState<FinanceCategoryRecord[]>([]);
  const [entries, setEntries] = useState<FinanceEntryRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [filteredTotalCents, setFilteredTotalCents] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<'NEWEST' | 'OLDEST' | 'HIGHEST_AMOUNT'>('NEWEST');

  const [editingEntry, setEditingEntry] = useState<FinanceEntryRecord | null>(null);
  const [deletingEntry, setDeletingEntry] = useState<FinanceEntryRecord | null>(null);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive),
    [categories],
  );

  const loadCategories = useCallback(async () => {
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const cats = await fetchFinanceCategoriesApi(cfg, type);
      setCategories(cats);
    } catch (err) {
      onToast(
        'error',
        'Failed to load categories',
        err instanceof Error ? err.message : 'Unable to fetch categories.',
      );
    }
  }, [runtimeConfig, type, onToast]);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const res = await fetchFinanceEntriesApi(cfg, {
        type,
        search: search.trim() || undefined,
        category: filterCategory || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        sortBy,
        page,
        limit: 10,
      });
      setEntries(res.items);
      setTotal(res.total);
      setFilteredTotalCents(res.filteredTotalCents);
      setTotalPages(res.totalPages);
    } catch (err) {
      onToast(
        'error',
        `Failed to load ${pluralLabel.toLowerCase()}`,
        err instanceof Error ? err.message : 'Unable to fetch entries.',
      );
    } finally {
      setLoading(false);
    }
  }, [runtimeConfig, type, pluralLabel, search, filterCategory, dateFrom, dateTo, sortBy, page, onToast]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    void loadEntries();
  }, [loadEntries]);

  const {
    register: registerCreate,
    handleSubmit: handleCreateSubmit,
    reset: resetCreate,
    formState: { errors: createErrors, isSubmitting: isCreating },
  } = useForm<EntryFormValues>({
    resolver: zodResolver(entryFormSchema),
    defaultValues: {
      date: getTodayColombo(),
      amountLkr: '',
      category: '',
      note: '',
    },
  });

  const {
    register: registerEdit,
    handleSubmit: handleEditSubmit,
    reset: resetEdit,
    formState: { errors: editErrors, isSubmitting: isEditing },
  } = useForm<EntryFormValues>({
    resolver: zodResolver(entryFormSchema),
    defaultValues: {
      date: getTodayColombo(),
      amountLkr: '',
      category: '',
      note: '',
    },
  });

  const onCreateSubmit = async (values: EntryFormValues) => {
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await createFinanceEntryApi(cfg, {
        type,
        date: values.date,
        amountCents: Math.round(Number(values.amountLkr) * 100),
        category: values.category,
        note: values.note?.trim() || undefined,
      });
      resetCreate({
        date: getTodayColombo(),
        amountLkr: '',
        category: values.category,
        note: '',
      });
      setPage(1);
      await loadEntries();
      onToast('success', `${label} added`, 'Entry saved.');
    } catch (err) {
      onToast(
        'error',
        `Unable to add ${label.toLowerCase()}`,
        err instanceof Error ? err.message : 'Request failed.',
      );
    }
  };

  const openEditModal = (entry: FinanceEntryRecord) => {
    setEditingEntry(entry);
    resetEdit({
      date: entry.date,
      amountLkr: (entry.amountCents / 100).toFixed(2),
      category: entry.category,
      note: entry.note ?? '',
    });
  };

  const onEditSubmit = async (values: EntryFormValues) => {
    if (!editingEntry) return;
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const patch =
        editingEntry.source === 'AD_AUTO'
          ? {
              amountCents: Math.round(Number(values.amountLkr) * 100),
              note: values.note?.trim() ?? '',
            }
          : {
              date: values.date,
              amountCents: Math.round(Number(values.amountLkr) * 100),
              category: values.category,
              note: values.note?.trim() ?? '',
            };
      await updateFinanceEntryApi(cfg, editingEntry.id, patch);
      setEditingEntry(null);
      await loadEntries();
      onToast('success', `${label} updated`, 'Changes saved.');
    } catch (err) {
      onToast(
        'error',
        'Update failed',
        err instanceof Error ? err.message : 'Unable to update entry.',
      );
    }
  };

  const confirmDelete = async () => {
    if (!deletingEntry) return;
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await deleteFinanceEntryApi(cfg, deletingEntry.id);
      setDeletingEntry(null);
      await loadEntries();
      onToast('success', `${label} deleted`, 'Entry removed.');
    } catch (err) {
      onToast(
        'error',
        'Delete failed',
        err instanceof Error ? err.message : 'Unable to delete entry.',
      );
    }
  };

  const handleAddCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await createFinanceCategoryApi(cfg, { type, name: trimmed });
      setNewCategoryName('');
      await loadCategories();
      onToast('success', 'Category added', `"${trimmed}" is now available.`);
    } catch (err) {
      onToast(
        'error',
        'Unable to add category',
        err instanceof Error ? err.message : 'Request failed.',
      );
    }
  };

  const handleSaveCategoryRename = async (id: string) => {
    const trimmed = editingCategoryName.trim();
    if (!trimmed) return;
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await updateFinanceCategoryApi(cfg, id, { name: trimmed });
      setEditingCategoryId(null);
      setEditingCategoryName('');
      await Promise.all([loadCategories(), loadEntries()]);
      onToast('success', 'Category renamed', 'Category updated.');
    } catch (err) {
      onToast(
        'error',
        'Rename failed',
        err instanceof Error ? err.message : 'Unable to rename category.',
      );
    }
  };

  const handleToggleCategoryActive = async (cat: FinanceCategoryRecord) => {
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await updateFinanceCategoryApi(cfg, cat.id, { isActive: !cat.isActive });
      await loadCategories();
      onToast(
        'success',
        cat.isActive ? 'Category archived' : 'Category restored',
        `${cat.name} updated.`,
      );
    } catch (err) {
      onToast(
        'error',
        'Update failed',
        err instanceof Error ? err.message : 'Unable to update category.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Add {label}</h2>
            <p className="text-xs text-slate-500">
              Record a manual {label.toLowerCase()} entry in LKR (Asia/Colombo date).
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setCategoriesOpen(true)}>
            <Tags className="h-4 w-4" />
            Manage Categories
          </Button>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateSubmit(onCreateSubmit)} className="grid gap-3 sm:grid-cols-5">
            <div>
              <label htmlFor={`${type}-date`} className="mb-1 block text-xs font-medium text-slate-600">
                Date
              </label>
              <Input id={`${type}-date`} type="date" {...registerCreate('date')} />
              {createErrors.date && (
                <p className="mt-1 text-xs text-red-600">{createErrors.date.message}</p>
              )}
            </div>

            <div>
              <label htmlFor={`${type}-category`} className="mb-1 block text-xs font-medium text-slate-600">
                Category
              </label>
              <Select id={`${type}-category`} {...registerCreate('category')}>
                <option value="">Select category...</option>
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </Select>
              {createErrors.category && (
                <p className="mt-1 text-xs text-red-600">{createErrors.category.message}</p>
              )}
            </div>

            <div>
              <label htmlFor={`${type}-amount`} className="mb-1 block text-xs font-medium text-slate-600">
                Amount (LKR)
              </label>
              <Input
                id={`${type}-amount`}
                {...registerCreate('amountLkr')}
                inputMode="decimal"
                placeholder="e.g., 1500.00"
              />
              {createErrors.amountLkr && (
                <p className="mt-1 text-xs text-red-600">{createErrors.amountLkr.message}</p>
              )}
            </div>

            <div>
              <label htmlFor={`${type}-note`} className="mb-1 block text-xs font-medium text-slate-600">
                Note (optional)
              </label>
              <Input id={`${type}-note`} {...registerCreate('note')} placeholder="Details..." />
            </div>

            <div className="flex items-end">
              <Button type="submit" className="h-9 w-full" disabled={isCreating}>
                <Plus className="h-4 w-4" />
                {isCreating ? 'Saving...' : `Add ${label}`}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Wallet className="h-4 w-4 text-primary" />
              <h2 className="text-base font-semibold text-gray-900">
                {pluralLabel} ({total})
              </h2>
              <span
                className="rounded-lg bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary"
                data-testid="filtered-total"
              >
                Total: {formatCurrencyLKR(filteredTotalCents / 100)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-48">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  aria-label={`Search ${pluralLabel.toLowerCase()}`}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search note/category..."
                  className="pl-9"
                />
              </div>

              <Select
                aria-label="Filter by category"
                value={filterCategory}
                onChange={(e) => {
                  setFilterCategory(e.target.value);
                  setPage(1);
                }}
                className="w-40"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                    {!c.isActive ? ' (Archived)' : ''}
                  </option>
                ))}
              </Select>

              <Input
                aria-label="Date from"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                className="w-36"
              />
              <Input
                aria-label="Date to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                className="w-36"
              />

              <Select
                aria-label="Sort entries"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as 'NEWEST' | 'OLDEST' | 'HIGHEST_AMOUNT');
                  setPage(1);
                }}
                className="w-36"
              >
                <option value="NEWEST">Newest First</option>
                <option value="OLDEST">Oldest First</option>
                <option value="HIGHEST_AMOUNT">Highest Amount</option>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Note</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3 text-right">Amount (LKR)</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && entries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                      Loading...
                    </td>
                  </tr>
                ) : entries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                      <div className="flex flex-col items-center gap-2">
                        <span>No {pluralLabel.toLowerCase()} recorded yet.</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => document.getElementById(`${type}-amount`)?.focus()}
                        >
                          Record your first {label.toLowerCase()}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  entries.map((entry) => {
                    const locked =
                      entry.source === 'ORDER_DISPATCH' || entry.source === 'ORDER_RETURN';
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 text-slate-700">{entry.date}</td>
                        <td className="px-4 py-2.5 font-medium text-slate-900">
                          <div className="flex items-center gap-2">
                            <span>{entry.category}</span>
                            {entry.isReversal && (
                              <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                                Reversal
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-500">{entry.note || '—'}</td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                            {entry.source === 'MANUAL'
                              ? 'Manual'
                              : entry.source === 'AD_AUTO'
                                ? 'Ad Auto'
                                : entry.source === 'ORDER_RETURN'
                                  ? 'Order Return'
                                  : 'Order Dispatch'}
                          </span>
                        </td>
                        <td
                          className={`px-4 py-2.5 text-right font-medium tabular-nums ${
                            entry.isReversal ? 'text-rose-700' : 'text-slate-900'
                          }`}
                        >
                          {entry.isReversal ? '-' : ''}
                          {formatCurrencyLKR(entry.amountCents / 100)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {!locked && (
                            <div className="inline-flex items-center gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openEditModal(entry)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Edit
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setDeletingEntry(entry)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-red-600" />
                                Delete
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(editingEntry)}
        onClose={() => setEditingEntry(null)}
        title={`Edit ${label}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleEditSubmit(onEditSubmit)} className="space-y-4">
          {editingEntry?.source !== 'AD_AUTO' && (
            <>
              <div>
                <label htmlFor="edit-entry-date" className="mb-1 block text-xs font-medium text-slate-600">
                  Date
                </label>
                <Input id="edit-entry-date" type="date" {...registerEdit('date')} />
                {editErrors.date && (
                  <p className="mt-1 text-xs text-red-600">{editErrors.date.message}</p>
                )}
              </div>
              <div>
                <label htmlFor="edit-entry-category" className="mb-1 block text-xs font-medium text-slate-600">
                  Category
                </label>
                <Select id="edit-entry-category" {...registerEdit('category')}>
                  {activeCategories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            </>
          )}

          <div>
            <label htmlFor="edit-entry-amount" className="mb-1 block text-xs font-medium text-slate-600">
              Amount (LKR)
            </label>
            <Input id="edit-entry-amount" {...registerEdit('amountLkr')} inputMode="decimal" />
            {editErrors.amountLkr && (
              <p className="mt-1 text-xs text-red-600">{editErrors.amountLkr.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="edit-entry-note" className="mb-1 block text-xs font-medium text-slate-600">
              Note
            </label>
            <Textarea id="edit-entry-note" {...registerEdit('note')} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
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
        title={`Delete ${label}`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Delete this {label.toLowerCase()} entry ({deletingEntry?.category} ·{' '}
            {deletingEntry ? formatCurrencyLKR(deletingEntry.amountCents / 100) : ''}) on{' '}
            {deletingEntry?.date}?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeletingEntry(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => void confirmDelete()}>
              Delete Entry
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={categoriesOpen}
        onClose={() => setCategoriesOpen(false)}
        title={`Manage ${label} Categories`}
        description="System categories cannot be renamed or archived. Custom categories can be added, renamed, or archived."
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <Input
              aria-label="New category name"
              value={newCategoryName}
              onChange={(e) => setNewCategoryName(e.target.value)}
              placeholder={`New ${label.toLowerCase()} category...`}
            />
            <Button type="button" onClick={() => void handleAddCategory()}>
              <Plus className="h-4 w-4" />
              Add
            </Button>
          </div>

          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {categories.map((cat) => (
              <div key={cat.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <div className="flex items-center gap-2">
                  {editingCategoryId === cat.id ? (
                    <Input
                      value={editingCategoryName}
                      onChange={(e) => setEditingCategoryName(e.target.value)}
                      className="h-8 w-44"
                    />
                  ) : (
                    <span className={cat.isActive ? 'font-medium text-slate-900' : 'text-slate-400 line-through'}>
                      {cat.name}
                    </span>
                  )}
                  {cat.isSystem && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                      System
                    </span>
                  )}
                </div>

                {!cat.isSystem && (
                  <div className="flex items-center gap-1.5">
                    {editingCategoryId === cat.id ? (
                      <>
                        <Button
                          size="sm"
                          onClick={() => void handleSaveCategoryRename(cat.id)}
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setEditingCategoryId(null)}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingCategoryId(cat.id);
                            setEditingCategoryName(cat.name);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void handleToggleCategoryActive(cat)}
                        >
                          {cat.isActive ? (
                            <>
                              <Archive className="h-3.5 w-3.5" />
                              Archive
                            </>
                          ) : (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore
                            </>
                          )}
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </Dialog>
    </div>
  );
}
