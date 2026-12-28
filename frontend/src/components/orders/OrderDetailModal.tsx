import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CALL_OUTCOME_LABELS,
  CALL_OUTCOMES,
  DesktopRuntimeConfig,
  LocationEntry,
  OrderRecord,
  ReturnCondition,
} from '@privateprofit/shared';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  PhoneCall,
  PhoneForwarded,
  RefreshCw,
  RotateCcw,
  Save,
  Truck,
  XCircle,
} from 'lucide-react';
import { ReturnConditionBadge, StatusBadge } from '@/components/ui/Badges';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog, SlideOverDrawer } from '@/components/ui/Dialog';
import { Input, Select, Textarea } from '@/components/ui/FormControls';
import { OrderUpdatePatch } from '@/hooks/usePrivateProfitStore';
import {
  ApiError,
  fetchFinanceSettingsApi,
  getRuntimeConfig,
  ReturnOrderPayload,
} from '@/services/apiClient';
import { formatCurrencyLKR, formatDateTime } from '@/utils/formatters';

const orderEditSchema = z.object({
  customerName: z.string().trim().min(2, 'Customer name is required'),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,20}$/, 'Enter a valid phone number'),
  secondaryPhoneNumber: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{0,20}$/, 'Enter a valid secondary phone number')
    .optional(),
  address: z.string().trim().min(5, 'Delivery address is required'),
  province: z.string().trim().min(1, 'Province is required'),
  district: z.string().trim().min(1, 'District is required'),
  city: z.string().trim().min(1, 'City / Town is required'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1'),
  orderAmount: z.coerce.number().min(0, 'Amount cannot be negative'),
  callOutcome: z.enum(CALL_OUTCOMES),
  notes: z.string().max(1000, 'Notes cannot exceed 1000 characters'),
});

type OrderEditFormValues = z.infer<typeof orderEditSchema>;

interface OrderDetailModalProps {
  order: OrderRecord | null;
  locations: LocationEntry[];
  runtimeConfig?: DesktopRuntimeConfig | null;
  onClose: () => void;
  onSave: (id: string, patch: OrderUpdatePatch) => Promise<void>;
  onReturnOrder?: (id: string, payload: ReturnOrderPayload) => Promise<void>;
  onCopyPhone: (phone: string) => void;
}

export function OrderDetailModal({
  order,
  locations,
  runtimeConfig,
  onClose,
  onSave,
  onReturnOrder,
  onCopyPhone,
}: OrderDetailModalProps) {
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancellationReason, setCancellationReason] = useState('');
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [returnCondition, setReturnCondition] = useState<ReturnCondition | ''>('');
  const [returnCourierFeeLkr, setReturnCourierFeeLkr] = useState('0');
  const [returnNote, setReturnNote] = useState('');
  const [returnError, setReturnError] = useState<string | null>(null);
  const [isReturning, setIsReturning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<{ message: string; isConflict: boolean } | null>(null);
  const loadedOrderIdRef = useRef<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<OrderEditFormValues>({
    resolver: zodResolver(orderEditSchema),
  });

  useEffect(() => {
    if (!order) {
      loadedOrderIdRef.current = null;
      setSaveError(null);
      return;
    }
    if (loadedOrderIdRef.current !== order.id) {
      loadedOrderIdRef.current = order.id;
      reset({
        customerName: order.customerName,
        phoneNumber: order.phoneNumber,
        secondaryPhoneNumber: order.secondaryPhoneNumber ?? '',
        address: order.address,
        province: order.province,
        district: order.district,
        city: order.city,
        quantity: order.quantity,
        orderAmount: order.orderAmount,
        callOutcome: order.callOutcome,
        notes: order.notes,
      });
      setCancellationReason(order.cancellationReason ?? '');
      setSaveError(null);
    }
  }, [order, reset]);

  const handleReloadLatest = () => {
    if (!order) return;
    reset({
      customerName: order.customerName,
      phoneNumber: order.phoneNumber,
      secondaryPhoneNumber: order.secondaryPhoneNumber ?? '',
      address: order.address,
      province: order.province,
      district: order.district,
      city: order.city,
      quantity: order.quantity,
      orderAmount: order.orderAmount,
      callOutcome: order.callOutcome,
      notes: order.notes,
    });
    setCancellationReason(order.cancellationReason ?? '');
    setSaveError(null);
  };

  if (!order) return null;

  const isReturnedLocked = order.status === 'RETURNED';
  const isDispatchLocked = Boolean(order.financeRecorded) || isReturnedLocked;
  const canMarkReturned =
    order.status === 'DISPATCHED' && Boolean(order.financeRecorded) && Boolean(onReturnOrder);
  const activeLocations = locations.filter((l) => l.isActive);
  const selectedProvince = watch('province');
  const selectedDistrict = watch('district');
  const selectedCallOutcome = watch('callOutcome');

  const provinces = Array.from(new Set(activeLocations.map((l) => l.province))).sort();
  const districts = Array.from(
    new Set(
      activeLocations
        .filter((l) => !selectedProvince || l.province === selectedProvince)
        .map((l) => l.district),
    ),
  ).sort();
  const cities = Array.from(
    new Set(
      activeLocations
        .filter(
          (l) =>
            (!selectedProvince || l.province === selectedProvince) &&
            (!selectedDistrict || l.district === selectedDistrict),
        )
        .map((l) => l.city),
    ),
  ).sort();

  const submitForm = async (values: OrderEditFormValues, nextStatus?: OrderRecord['status']) => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const payload = isDispatchLocked
        ? {
            customerName: values.customerName,
            phoneNumber: values.phoneNumber,
            secondaryPhoneNumber: values.secondaryPhoneNumber,
            address: values.address,
            province: values.province,
            district: values.district,
            city: values.city,
            callOutcome: values.callOutcome,
            notes: values.notes,
          }
        : {
            ...values,
            status: nextStatus ?? order.status,
          };
      await onSave(order.id, payload);
      onClose();
    } catch (err) {
      const isConflict = err instanceof ApiError && err.status === 409;
      setSaveError({
        message: err instanceof Error ? err.message : 'Unable to save order changes.',
        isConflict,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmCancellation = async () => {
    if (isSaving) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      await onSave(order.id, {
        status: 'CANCELLED',
        cancellationReason: cancellationReason.trim() || 'Cancelled manually by operator',
        callOutcome: selectedCallOutcome,
        notes: watch('notes'),
      });
      setConfirmCancelOpen(false);
      onClose();
    } catch (err) {
      setConfirmCancelOpen(false);
      const isConflict = err instanceof ApiError && err.status === 409;
      setSaveError({
        message: err instanceof Error ? err.message : 'Unable to cancel order.',
        isConflict,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const openReturnDialog = async () => {
    setReturnCondition('');
    setReturnNote('');
    setReturnError(null);
    setReturnCourierFeeLkr('0');
    setReturnDialogOpen(true);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const settings = await fetchFinanceSettingsApi(cfg);
      setReturnCourierFeeLkr((settings.shippingFeeCents / 100).toFixed(2));
    } catch {
      // Keep default 0 if settings cannot be fetched
    }
  };

  const handleConfirmReturn = async () => {
    if (!order || !onReturnOrder || isReturning) return;
    if (!returnCondition) {
      setReturnError('Please select a return condition (Resellable or Damaged).');
      return;
    }
    const trimmedFee = returnCourierFeeLkr.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmedFee) || Number(trimmedFee) < 0) {
      setReturnError('Return courier fee must be 0 or greater (max 2 decimals).');
      return;
    }

    setIsReturning(true);
    setReturnError(null);
    try {
      await onReturnOrder(order.id, {
        condition: returnCondition,
        returnCourierFeeCents: Math.round(Number(trimmedFee) * 100),
        note: returnNote.trim() || undefined,
        expectedVersion: order.version,
      });
      setReturnDialogOpen(false);
      onClose();
    } catch (err) {
      setReturnError(err instanceof Error ? err.message : 'Unable to mark order as returned.');
    } finally {
      setIsReturning(false);
    }
  };

  const footerActions = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-1.5">
        {!isDispatchLocked &&
          order.status !== 'CONTACTING_CUSTOMER' &&
          order.status !== 'CONFIRMED' && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={handleSubmit((values) => void submitForm(values, 'CONTACTING_CUSTOMER'))}
            >
              <PhoneCall className="h-3.5 w-3.5" />
              Mark Contacting
            </Button>
          )}

        {!isDispatchLocked && order.status !== 'CONFIRMED' && (
          <Button
            type="button"
            size="sm"
            variant="success"
            disabled={isSaving}
            onClick={handleSubmit((values) => void submitForm(values, 'CONFIRMED'))}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Confirm Order
          </Button>
        )}

        {!isDispatchLocked && order.status !== 'DISPATCHED' && (
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={isSaving}
            onClick={handleSubmit((values) => void submitForm(values, 'DISPATCHED'))}
          >
            <Truck className="h-3.5 w-3.5" />
            Dispatch Order
          </Button>
        )}

        {!isDispatchLocked && order.status !== 'CANCELLED' && (
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={isSaving}
            onClick={() => setConfirmCancelOpen(true)}
          >
            <XCircle className="h-3.5 w-3.5" />
            Cancel Order
          </Button>
        )}

        {canMarkReturned && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isSaving || isReturning}
            onClick={() => void openReturnDialog()}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Mark as Returned
          </Button>
        )}
      </div>

      <div className="flex gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={isSaving} onClick={onClose}>
          Close
        </Button>
        {!isReturnedLocked && (
          <Button type="submit" size="sm" form="order-detail-form" loading={isSaving}>
            <Save className="h-3.5 w-3.5" />
            {isSaving ? 'Saving...' : 'Save Changes'}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <SlideOverDrawer
        open={Boolean(order)}
        onClose={onClose}
        title={`Order ${order.orderId}`}
        description={`Imported ${formatDateTime(order.importedDate)} • Last updated ${formatDateTime(order.updatedDate)}`}
        widthClass="max-w-[620px]"
        footer={footerActions}
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/50 p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={order.status} />
              <span className="text-xs text-muted-foreground tabular-nums">
                Version #{order.version}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-foreground tabular-nums">
                {order.phoneNumber}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onCopyPhone(order.phoneNumber)}
              >
                <Copy className="h-3.5 w-3.5" />
                Copy
              </Button>
              <a
                href={`tel:${order.phoneNumber}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-3 text-xs font-medium text-brand transition-colors hover:bg-brand-soft-hover"
              >
                <PhoneForwarded className="h-3.5 w-3.5" />
                Call Device
              </a>
            </div>
          </div>

          {isReturnedLocked ? (
            <div className="space-y-1.5 rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-xs text-foreground">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">
                  Returned orders are locked and cannot be edited.
                </span>
                {order.returnCondition && (
                  <ReturnConditionBadge condition={order.returnCondition} />
                )}
              </div>
              <p className="text-muted-foreground tabular-nums">
                Return courier fee:{' '}
                <span className="font-semibold text-foreground">
                  {formatCurrencyLKR((order.returnCourierFeeCents ?? 0) / 100)}
                </span>
                {order.returnedAt ? ` • Returned ${formatDateTime(order.returnedAt)}` : ''}
                {order.returnNote ? ` • Note: ${order.returnNote}` : ''}
              </p>
            </div>
          ) : isDispatchLocked ? (
            <div className="rounded-xl border border-info-border bg-info-soft px-4 py-3 text-xs font-medium text-foreground">
              Dispatched orders are locked. Use Mark as Returned if the customer returns this order.
            </div>
          ) : null}

          {saveError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-border bg-warning-soft p-3.5 text-xs text-foreground"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                <div>
                  <p className="font-semibold">
                    {saveError.isConflict
                      ? `Sync Conflict (Latest server version: #${order.version})`
                      : 'Unable to Save Changes'}
                  </p>
                  <p className="mt-0.5 text-muted-foreground">{saveError.message}</p>
                </div>
              </div>
              {saveError.isConflict && (
                <Button type="button" size="sm" variant="outline" onClick={handleReloadLatest}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reload Latest Order
                </Button>
              )}
            </div>
          )}

          <form
            id="order-detail-form"
            onSubmit={handleSubmit((values) => void submitForm(values))}
            className="space-y-5"
          >
            <fieldset disabled={isReturnedLocked} className="space-y-5">
              {/* 1. Customer & Contact Details */}
              <div className="space-y-3 rounded-xl border border-border bg-background/50 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Customer &amp; Contact Details
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Customer Name</label>
                    <Input {...register('customerName')} className="mt-1" />
                    {errors.customerName && (
                      <p className="mt-1 text-xs text-destructive">{errors.customerName.message}</p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Primary Phone</label>
                    <Input {...register('phoneNumber')} className="mt-1 font-mono tabular-nums" />
                    {errors.phoneNumber && (
                      <p className="mt-1 text-xs text-destructive">{errors.phoneNumber.message}</p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-medium text-muted-foreground">
                      Secondary Phone
                    </label>
                    <Input
                      {...register('secondaryPhoneNumber')}
                      placeholder="Optional"
                      className="mt-1 font-mono tabular-nums"
                    />
                    {errors.secondaryPhoneNumber && (
                      <p className="mt-1 text-xs text-destructive">
                        {errors.secondaryPhoneNumber.message}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. Delivery Address & Location */}
              <div className="space-y-3 rounded-xl border border-border bg-background/50 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Delivery Address &amp; Location
                </h3>
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Delivery Address</label>
                  <Input {...register('address')} className="mt-1" />
                  {errors.address && (
                    <p className="mt-1 text-xs text-destructive">{errors.address.message}</p>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Province</label>
                    <Select
                      {...register('province', {
                        onChange: () => {
                          setValue('district', '');
                          setValue('city', '');
                        },
                      })}
                      className="mt-1"
                    >
                      <option value="">Select Province</option>
                      {selectedProvince === 'Unassigned' && (
                        <option value="Unassigned">Unassigned</option>
                      )}
                      {provinces.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </Select>
                    {errors.province && (
                      <p className="mt-1 text-xs text-destructive">{errors.province.message}</p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-medium text-muted-foreground">District</label>
                    <Select
                      {...register('district', {
                        onChange: () => setValue('city', ''),
                      })}
                      className="mt-1"
                    >
                      <option value="">Select District</option>
                      {selectedDistrict === 'Unassigned' && (
                        <option value="Unassigned">Unassigned</option>
                      )}
                      {districts.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </Select>
                    {errors.district && (
                      <p className="mt-1 text-xs text-destructive">{errors.district.message}</p>
                    )}
                  </div>

                  <div>
                    <label className="text-xs font-medium text-muted-foreground">City / Town</label>
                    <Select {...register('city')} className="mt-1">
                      <option value="">Select City / Town</option>
                      {watch('city') === 'Unassigned' && (
                        <option value="Unassigned">Unassigned</option>
                      )}
                      {cities.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                    {errors.city && (
                      <p className="mt-1 text-xs text-destructive">{errors.city.message}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* 3. Order & Financial Information */}
              <div className="space-y-3 rounded-xl border border-border bg-background/50 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Order &amp; Financial Information
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Product</label>
                    <Input value={order.product} disabled className="mt-1" />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">Quantity</label>
                    <Input
                      type="number"
                      min={1}
                      disabled={isDispatchLocked}
                      {...register('quantity')}
                      className="mt-1 tabular-nums"
                    />
                    {errors.quantity && (
                      <p className="mt-1 text-xs text-destructive">{errors.quantity.message}</p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-medium text-muted-foreground">
                      Order Amount (LKR) — {formatCurrencyLKR(order.orderAmount)}
                    </label>
                    <Input
                      type="number"
                      step="0.01"
                      disabled={isDispatchLocked}
                      {...register('orderAmount')}
                      className="mt-1 tabular-nums"
                    />
                    {errors.orderAmount && (
                      <p className="mt-1 text-xs text-destructive">{errors.orderAmount.message}</p>
                    )}
                  </div>
                </div>
              </div>

              {/* 4. Call Outcome & Notes */}
              <div className="space-y-3 rounded-xl border border-border bg-background/50 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Notes &amp; Call History
                </h3>
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Call Outcome</label>
                  <Select {...register('callOutcome')} className="mt-1">
                    {CALL_OUTCOMES.map((outcome) => (
                      <option key={outcome} value={outcome}>
                        {CALL_OUTCOME_LABELS[outcome]}
                      </option>
                    ))}
                  </Select>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    Note: Failed or unanswered call outcomes keep the order pending — never auto-cancelled.
                  </p>
                </div>

                <div>
                  <label className="text-xs font-medium text-muted-foreground">
                    Call &amp; Delivery Notes
                  </label>
                  <Textarea
                    {...register('notes')}
                    placeholder="Record call attempts, customer delivery instructions, or landmarks..."
                    className="mt-1"
                  />
                  {errors.notes && (
                    <p className="mt-1 text-xs text-destructive">{errors.notes.message}</p>
                  )}
                </div>

                {order.status === 'CANCELLED' && order.cancellationReason && (
                  <div className="rounded-lg border border-destructive-border bg-destructive-soft px-3 py-2 text-xs text-destructive">
                    <span className="font-semibold">Cancellation Reason:</span>{' '}
                    {order.cancellationReason}
                  </div>
                )}
              </div>
            </fieldset>
          </form>
        </div>
      </SlideOverDrawer>

      <ConfirmDialog
        open={confirmCancelOpen}
        onClose={() => setConfirmCancelOpen(false)}
        onConfirm={() => void handleConfirmCancellation()}
        title="Confirm Order Cancellation"
        message={`Are you sure you want to cancel order ${order.orderId} for ${order.customerName}? Cancelled orders are preserved in Cancelled Orders and never deleted.`}
        confirmLabel="Cancel Order"
      >
        <div>
          <label className="text-xs font-medium text-muted-foreground">
            Cancellation Reason (optional)
          </label>
          <Input
            value={cancellationReason}
            onChange={(e) => setCancellationReason(e.target.value)}
            placeholder="e.g., Customer declined order, duplicate submission..."
            className="mt-1"
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={returnDialogOpen}
        onClose={() => setReturnDialogOpen(false)}
        onConfirm={() => void handleConfirmReturn()}
        title="Confirm Order Return"
        message={`Mark order ${order.orderId} (${order.product} × ${order.quantity}) as RETURNED? This reverses the order income, updates stock/product cost if resellable, records the return courier fee, and locks the order.`}
        confirmLabel={isReturning ? 'Recording Return...' : 'Confirm Return'}
      >
        <div className="space-y-3">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Returned Item Condition <span className="text-destructive">*</span>
            </p>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface p-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted">
                <input
                  type="radio"
                  name="returnCondition"
                  value="RESELLABLE"
                  checked={returnCondition === 'RESELLABLE'}
                  onChange={() => setReturnCondition('RESELLABLE')}
                  className="accent-brand"
                />
                Resellable (Restore stock)
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface p-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted">
                <input
                  type="radio"
                  name="returnCondition"
                  value="DAMAGED"
                  checked={returnCondition === 'DAMAGED'}
                  onChange={() => setReturnCondition('DAMAGED')}
                  className="accent-brand"
                />
                Damaged (Return loss)
              </label>
            </div>
          </div>

          <div>
            <label
              htmlFor="return-courier-fee"
              className="text-xs font-medium text-muted-foreground"
            >
              Return Courier Fee (LKR)
            </label>
            <Input
              id="return-courier-fee"
              type="text"
              inputMode="decimal"
              value={returnCourierFeeLkr}
              onChange={(e) => setReturnCourierFeeLkr(e.target.value)}
              placeholder="e.g., 300.00 (0 if none)"
              className="mt-1 tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="return-note" className="text-xs font-medium text-muted-foreground">
              Return Note (optional)
            </label>
            <Input
              id="return-note"
              value={returnNote}
              onChange={(e) => setReturnNote(e.target.value)}
              placeholder="e.g., Customer unreachable, box torn..."
              className="mt-1"
            />
          </div>

          {returnError && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {returnError}
            </p>
          )}
        </div>
      </ConfirmDialog>
    </>
  );
}
