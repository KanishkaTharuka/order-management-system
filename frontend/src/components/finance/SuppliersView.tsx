import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Archive, Pencil, Plus, RotateCcw, Search, Truck } from 'lucide-react';
import { SupplierRecord } from '@privateprofit/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { Input, Select, Textarea } from '@/components/ui/FormControls';
import { SupplierPayload } from '@/services/apiClient';

const supplierFormSchema = z.object({
  name: z.string().trim().min(1, 'Supplier name is required').max(120, 'Name is too long'),
  phone: z.string().trim().max(40, 'Phone number is too long').optional(),
  notes: z.string().trim().max(500, 'Notes are too long').optional(),
});

type SupplierFormValues = z.infer<typeof supplierFormSchema>;

interface SuppliersViewProps {
  suppliers: SupplierRecord[];
  onCreateSupplier: (payload: SupplierPayload) => Promise<void>;
  onUpdateSupplier: (
    id: string,
    patch: Partial<SupplierPayload> & { isActive?: boolean },
  ) => Promise<void>;
}

export function SuppliersView({
  suppliers,
  onCreateSupplier,
  onUpdateSupplier,
}: SuppliersViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'ARCHIVED'>('ACTIVE');
  const [editingSupplier, setEditingSupplier] = useState<SupplierRecord | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const visibleSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (statusFilter === 'ACTIVE' && !s.isActive) return false;
      if (statusFilter === 'ARCHIVED' && s.isActive) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.phone ?? '').toLowerCase().includes(q) ||
        (s.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [suppliers, search, statusFilter]);

  const {
    register: registerCreate,
    handleSubmit: handleCreateSubmit,
    reset: resetCreate,
    formState: { errors: createErrors, isSubmitting: isCreating },
  } = useForm<SupplierFormValues>({
    resolver: zodResolver(supplierFormSchema),
    defaultValues: { name: '', phone: '', notes: '' },
  });

  const {
    register: registerEdit,
    handleSubmit: handleEditSubmit,
    reset: resetEdit,
    formState: { errors: editErrors, isSubmitting: isEditing },
  } = useForm<SupplierFormValues>({
    resolver: zodResolver(supplierFormSchema),
    defaultValues: { name: '', phone: '', notes: '' },
  });

  const onCreateSubmit = async (values: SupplierFormValues) => {
    setCreateError(null);
    try {
      await onCreateSupplier({
        name: values.name.trim(),
        phone: values.phone?.trim() || undefined,
        notes: values.notes?.trim() || undefined,
      });
      resetCreate({ name: '', phone: '', notes: '' });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to add supplier.');
    }
  };

  const openEditModal = (supplier: SupplierRecord) => {
    setEditError(null);
    setEditingSupplier(supplier);
    resetEdit({
      name: supplier.name,
      phone: supplier.phone ?? '',
      notes: supplier.notes ?? '',
    });
  };

  const onEditSubmit = async (values: SupplierFormValues) => {
    if (!editingSupplier) return;
    setEditError(null);
    try {
      await onUpdateSupplier(editingSupplier.id, {
        name: values.name.trim(),
        phone: values.phone?.trim() ?? '',
        notes: values.notes?.trim() ?? '',
      });
      setEditingSupplier(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update supplier.');
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-foreground">Add Supplier</h2>
          <p className="text-xs text-muted-foreground">
            Register suppliers for stock purchases. Suppliers can be archived without losing purchase history.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateSubmit(onCreateSubmit)} className="grid gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="create-supplier-name" className="mb-1 block text-xs font-medium text-muted-foreground">
                Supplier Name
              </label>
              <Input
                id="create-supplier-name"
                {...registerCreate('name')}
                placeholder="e.g., Lanka Wholesale"
              />
              {createErrors.name && (
                <p className="mt-1 text-xs text-destructive">{createErrors.name.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="create-supplier-phone" className="mb-1 block text-xs font-medium text-muted-foreground">
                Phone (optional)
              </label>
              <Input
                id="create-supplier-phone"
                {...registerCreate('phone')}
                placeholder="e.g., 0771234567"
                className="font-mono tabular-nums"
              />
              {createErrors.phone && (
                <p className="mt-1 text-xs text-destructive">{createErrors.phone.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="create-supplier-notes" className="mb-1 block text-xs font-medium text-muted-foreground">
                Notes (optional)
              </label>
              <Input
                id="create-supplier-notes"
                {...registerCreate('notes')}
                placeholder="e.g., Colombo Pettah"
              />
              {createErrors.notes && (
                <p className="mt-1 text-xs text-destructive">{createErrors.notes.message}</p>
              )}
            </div>

            <div className="flex items-end">
              <Button type="submit" className="h-9 w-full" disabled={isCreating}>
                <Plus className="h-4 w-4" />
                {isCreating ? 'Adding...' : 'Add Supplier'}
              </Button>
            </div>
          </form>
          {createError && <p className="mt-2 text-xs text-destructive">{createError}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-brand" />
            <h2 className="text-base font-semibold text-foreground tabular-nums">
              Suppliers ({visibleSuppliers.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                aria-label="Search suppliers"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search suppliers..."
                className="pl-9"
              />
            </div>

            <Select
              aria-label="Filter suppliers by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'ARCHIVED')}
              className="w-36"
            >
              <option value="ACTIVE">Active Only</option>
              <option value="ARCHIVED">Archived</option>
              <option value="ALL">All</option>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="max-h-[calc(100vh-320px)] min-h-[240px] overflow-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                <tr>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {visibleSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-muted-foreground">
                      {suppliers.length === 0 ? (
                        <div className="flex flex-col items-center gap-2">
                          <span>No suppliers added yet.</span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => document.getElementById('create-supplier-name')?.focus()}
                          >
                            Add your first supplier
                          </Button>
                        </div>
                      ) : (
                        'No suppliers match the current filter.'
                      )}
                    </td>
                  </tr>
                ) : (
                  visibleSuppliers.map((supplier) => (
                    <tr key={supplier.id} className="hover:bg-muted/50">
                      <td className="px-4 py-2.5 font-medium text-foreground">{supplier.name}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground tabular-nums">
                        {supplier.phone || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">{supplier.notes || '—'}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${
                            supplier.isActive
                              ? 'border-success-border bg-success-soft text-success'
                              : 'border-border bg-muted text-muted-foreground'
                          }`}
                        >
                          {supplier.isActive ? 'Active' : 'Archived'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditModal(supplier)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              void onUpdateSupplier(supplier.id, { isActive: !supplier.isActive })
                            }
                          >
                            {supplier.isActive ? (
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
        open={Boolean(editingSupplier)}
        onClose={() => setEditingSupplier(null)}
        title="Edit Supplier"
        description="Update supplier name, phone, or notes."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleEditSubmit(onEditSubmit)} className="space-y-4">
          <div>
            <label htmlFor="edit-supplier-name" className="mb-1 block text-xs font-medium text-muted-foreground">
              Supplier Name
            </label>
            <Input id="edit-supplier-name" {...registerEdit('name')} />
            {editErrors.name && (
              <p className="mt-1 text-xs text-destructive">{editErrors.name.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="edit-supplier-phone" className="mb-1 block text-xs font-medium text-muted-foreground">
              Phone (optional)
            </label>
            <Input id="edit-supplier-phone" {...registerEdit('phone')} className="font-mono tabular-nums" />
          </div>

          <div>
            <label htmlFor="edit-supplier-notes" className="mb-1 block text-xs font-medium text-muted-foreground">
              Notes (optional)
            </label>
            <Textarea id="edit-supplier-notes" {...registerEdit('notes')} />
          </div>

          {editError && <p className="text-xs text-destructive">{editError}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingSupplier(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isEditing}>
              {isEditing ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
