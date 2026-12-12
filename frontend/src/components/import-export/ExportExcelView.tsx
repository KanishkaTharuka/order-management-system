import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, Loader2, ShieldAlert } from 'lucide-react';
import {
  DesktopRuntimeConfig,
  ExportBatchRecord,
  ExportFormatType,
  OrderRecord,
} from '@toms/shared';
import { PriorityBadge } from '@/components/ui/Badges';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Select } from '@/components/ui/FormControls';
import {
  confirmExportBatchApi,
  fetchEligibleExportsApi,
  generateExportApi,
  getRuntimeConfig,
} from '@/services/apiClient';
import { formatCurrencyLKR, formatDateTime } from '@/utils/formatters';

interface ExportExcelViewProps {
  atlasConnected: boolean;
  runtimeConfig: DesktopRuntimeConfig | null;
  exportBatches: ExportBatchRecord[];
  onRefreshStore: () => Promise<void>;
  onToast: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

function downloadBase64Xlsx(base64: string, fileName: string): void {
  const byteChars = atob(base64);
  const byteNumbers = new Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNumbers)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function ExportExcelView({
  atlasConnected,
  runtimeConfig,
  exportBatches,
  onRefreshStore,
  onToast,
}: ExportExcelViewProps) {
  const [eligibleOrders, setEligibleOrders] = useState<OrderRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [includePreviouslyExported, setIncludePreviouslyExported] = useState(false);
  const [format, setFormat] = useState<ExportFormatType>('STANDARD_TOMS');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadEligible = useCallback(async () => {
    if (!atlasConnected) {
      setEligibleOrders([]);
      return;
    }
    setLoading(true);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const rows = await fetchEligibleExportsApi(cfg, includePreviouslyExported);
      setEligibleOrders(rows);
      setSelectedIds(new Set(rows.map((r) => r.id)));
    } catch (err) {
      onToast(
        'error',
        'Unable to load confirmed orders',
        err instanceof Error ? err.message : 'Request failed.',
      );
    } finally {
      setLoading(false);
    }
  }, [atlasConnected, runtimeConfig, includePreviouslyExported, onToast]);

  useEffect(() => {
    void loadEligible();
  }, [loadEligible]);

  const toggleAll = (checked: boolean) => {
    setSelectedIds(checked ? new Set(eligibleOrders.map((o) => o.id)) : new Set());
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExport = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    setExporting(true);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const dateStr = new Date().toISOString().slice(0, 10);
      const defaultName =
        format === 'COURIER_UPLOAD'
          ? `TOMS_Courier_Upload_${dateStr}.xlsx`
          : `TOMS_Confirmed_Orders_${dateStr}.xlsx`;

      let targetPath: string | undefined;
      if (window.tomsAPI) {
        const picked = await window.tomsAPI.selectExportSavePath(defaultName);
        if (picked.canceled || !picked.filePath) {
          setExporting(false);
          return;
        }
        targetPath = picked.filePath;
      }

      const res = await generateExportApi(cfg, {
        orderIds: ids,
        includePreviouslyExported,
        format,
        targetPath,
      });

      if (res.fileBase64) {
        downloadBase64Xlsx(res.fileBase64, res.fileName);
      }

      await onRefreshStore();
      await loadEligible();
      onToast(
        'success',
        'Excel file generated',
        `Saved ${res.exportedOrderCount} confirmed orders to ${res.savedPath ?? res.fileName}. Confirm batch below once verified.`,
      );
    } catch (err) {
      onToast(
        'error',
        'Export failed',
        err instanceof Error ? err.message : 'Unable to generate Excel file.',
      );
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmBatch = async (batchId: string) => {
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      await confirmExportBatchApi(cfg, batchId);
      await Promise.all([onRefreshStore(), loadEligible()]);
      onToast(
        'success',
        'Batch marked processed',
        'Orders in this batch are now marked with an export timestamp to prevent duplicate dispatch.',
      );
    } catch (err) {
      onToast(
        'error',
        'Confirmation failed',
        err instanceof Error ? err.message : 'Unable to confirm export batch.',
      );
    }
  };

  const pendingBatches = exportBatches.filter((b) => b.processingStatus === 'GENERATED');

  return (
    <div className="space-y-6">
      {pendingBatches.map((batch) => (
        <div
          key={batch.id}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="text-xs text-amber-900">
              <p className="font-semibold">
                Pending Verification: {batch.fileName} ({batch.orderCount} orders)
              </p>
              <p className="mt-0.5">
                Orders are NOT marked exported yet. Click confirm only after verifying the saved
                Excel file.
              </p>
            </div>
          </div>
          <Button variant="success" size="sm" onClick={() => void handleConfirmBatch(batch.id)}>
            <CheckCircle2 className="h-4 w-4" />
            Mark Batch as Processed
          </Button>
        </div>
      ))}

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Export Confirmed Orders to Excel
            </h2>
            <p className="text-xs text-slate-500">
              Strictly exports CONFIRMED orders only. Pending and Cancelled orders are never
              exported.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Select
              aria-label="Export format"
              value={format}
              onChange={(e) => setFormat(e.target.value as ExportFormatType)}
              className="w-56 text-xs"
            >
              <option value="STANDARD_TOMS">Standard TOMS Excel (.xlsx)</option>
              <option value="COURIER_UPLOAD">Courier Upload Format (excel_upload)</option>
            </Select>

            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={includePreviouslyExported}
                onChange={(e) => setIncludePreviouslyExported(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              Include previously exported
            </label>

            <Button
              onClick={() => void handleExport()}
              disabled={exporting || selectedIds.size === 0 || !atlasConnected}
            >
              <Download className="h-4 w-4" />
              {exporting ? 'Generating...' : `Export Selected (${selectedIds.size})`}
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center py-8 text-sm text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading confirmed orders...
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all confirmed orders"
                        checked={
                          eligibleOrders.length > 0 && selectedIds.size === eligibleOrders.length
                        }
                        onChange={(e) => toggleAll(e.target.checked)}
                      />
                    </th>
                    <th className="px-4 py-2.5">Order ID</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Phone</th>
                    <th className="px-4 py-2.5">District / City</th>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5">Amount</th>
                    <th className="px-4 py-2.5">Priority</th>
                    <th className="px-4 py-2.5">Export State</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {eligibleOrders.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-xs text-slate-500">
                        No eligible confirmed orders found.
                      </td>
                    </tr>
                  ) : (
                    eligibleOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5">
                          <input
                            type="checkbox"
                            aria-label={`Select order ${o.orderId}`}
                            checked={selectedIds.has(o.id)}
                            onChange={() => toggleRow(o.id)}
                          />
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs font-semibold">{o.orderId}</td>
                        <td className="px-4 py-2.5 text-xs font-medium">{o.customerName}</td>
                        <td className="px-4 py-2.5 font-mono text-xs">{o.phoneNumber}</td>
                        <td className="px-4 py-2.5 text-xs">
                          {o.district} / {o.city}
                        </td>
                        <td className="px-4 py-2.5 text-xs">
                          {o.product} (×{o.quantity})
                        </td>
                        <td className="px-4 py-2.5 text-xs font-medium">
                          {formatCurrencyLKR(o.orderAmount)}
                        </td>
                        <td className="px-4 py-2.5">
                          <PriorityBadge priority={o.priority} />
                        </td>
                        <td className="px-4 py-2.5 text-xs">
                          {o.exportedAt ? (
                            <span className="text-slate-500">
                              Exported {formatDateTime(o.exportedAt)}
                            </span>
                          ) : (
                            <span className="font-medium text-emerald-700">Ready to Export</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-sm font-semibold text-slate-900">Export Batch History</h3>
        </CardHeader>
        <CardContent className="p-0">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Exported At</th>
                <th className="px-4 py-2.5">Filename</th>
                <th className="px-4 py-2.5">Orders</th>
                <th className="px-4 py-2.5">Processing Status</th>
                <th className="px-4 py-2.5">Confirmed At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {exportBatches.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No export batches recorded yet.
                  </td>
                </tr>
              ) : (
                exportBatches.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-2.5 text-slate-600">{formatDateTime(b.exportedAt)}</td>
                    <td className="px-4 py-2.5 font-mono font-medium">{b.fileName}</td>
                    <td className="px-4 py-2.5">{b.orderCount}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          b.processingStatus === 'CONFIRMED_PROCESSED'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {b.processingStatus}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-500">
                      {formatDateTime(b.confirmedAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
