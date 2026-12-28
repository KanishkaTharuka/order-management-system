import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, History, Loader2, PackageCheck } from 'lucide-react';
import {
  DesktopRuntimeConfig,
  ExportBatchRecord,
  OrderRecord,
} from '@privateprofit/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import {
  fetchEligibleExportsApi,
  generateExportApi,
  getRuntimeConfig,
} from '@/services/apiClient';
import { formatCurrencyLKR, formatDateTime } from '@/utils/formatters';

interface ExportExcelViewProps {
  dbConnected: boolean;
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
  dbConnected,
  runtimeConfig,
  exportBatches,
  onRefreshStore,
  onToast,
}: ExportExcelViewProps) {
  const [eligibleOrders, setEligibleOrders] = useState<OrderRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const selectedTotalLkr = useMemo(
    () =>
      eligibleOrders
        .filter((o) => selectedIds.has(o.id))
        .reduce((sum, o) => sum + o.orderAmount, 0),
    [eligibleOrders, selectedIds],
  );

  const loadEligible = useCallback(async () => {
    if (!dbConnected) {
      setEligibleOrders([]);
      return;
    }
    setLoading(true);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const rows = await fetchEligibleExportsApi(cfg, true);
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
  }, [dbConnected, runtimeConfig, onToast]);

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
      const defaultName = `PrivateProfit_Confirmed_Orders_${dateStr}.xlsx`;

      let targetPath: string | undefined;
      if (window.privateProfitAPI) {
        const picked = await window.privateProfitAPI.selectExportSavePath(defaultName);
        if (picked.canceled || !picked.filePath) {
          setExporting(false);
          return;
        }
        targetPath = picked.filePath;
      }

      const res = await generateExportApi(cfg, {
        orderIds: ids,
        includePreviouslyExported: true,
        format: 'COURIER_UPLOAD',
        targetPath,
      });

      if (res.fileBase64) {
        downloadBase64Xlsx(res.fileBase64, res.fileName);
      }

      await onRefreshStore();
      await loadEligible();
      onToast(
        'success',
        'Excel file downloaded',
        `Saved ${res.exportedOrderCount} confirmed orders to ${res.savedPath ?? res.fileName}.`,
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

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Confirmed Ready</span>
            <PackageCheck className="h-4 w-4 text-success" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {eligibleOrders.length}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Eligible confirmed orders</p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Selected for Export</span>
            <CheckCircle2 className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {selectedIds.size}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {eligibleOrders.length > 0
              ? `${Math.round((selectedIds.size / eligibleOrders.length) * 100)}% of ready orders`
              : 'No orders selected'}
          </p>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Selected COD Total</span>
            <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {formatCurrencyLKR(selectedTotalLkr)}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Courier upload workbook (.xlsx)</p>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Export Confirmed Orders (.xlsx)
            </h2>
            <p className="text-xs text-muted-foreground">
              Select confirmed orders and download as an Excel / Apple Numbers compatible spreadsheet.
            </p>
          </div>

          <Button
            variant="primary"
            onClick={() => void handleExport()}
            disabled={exporting || selectedIds.size === 0 || !dbConnected}
            loading={exporting}
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>{exporting ? 'Downloading...' : `Download Selected (${selectedIds.size})`}</span>
          </Button>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading confirmed orders...
            </div>
          ) : eligibleOrders.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-muted/60">
                <FileSpreadsheet className="h-6 w-6 text-muted-foreground" />
              </div>
              <h3 className="mt-4 text-sm font-semibold text-foreground">
                No confirmed orders ready to export
              </h3>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Only orders with status <span className="font-medium text-foreground">Confirmed</span>{' '}
                appear here. Confirm pending orders after customer verification, then return to
                generate your courier Excel sheet.
              </p>
            </div>
          ) : (
            <div className="max-h-[calc(100vh-340px)] min-h-[240px] overflow-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                  <tr>
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all confirmed orders"
                        checked={
                          eligibleOrders.length > 0 && selectedIds.size === eligibleOrders.length
                        }
                        onChange={(e) => toggleAll(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-brand"
                      />
                    </th>
                    <th className="px-4 py-3">Order ID</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Phone</th>
                    <th className="px-4 py-3">District / City</th>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {eligibleOrders.map((o) => (
                    <tr key={o.id} className="transition-colors hover:bg-muted/50">
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Select order ${o.orderId}`}
                          checked={selectedIds.has(o.id)}
                          onChange={() => toggleRow(o.id)}
                          className="h-4 w-4 rounded border-border accent-brand"
                        />
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold tabular-nums text-foreground">
                        {o.orderId}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-medium text-foreground">
                        {o.customerName}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums text-muted-foreground">
                        {o.phoneNumber}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">
                        {o.district} / {o.city}
                      </td>
                      <td className="px-4 py-2.5 text-xs tabular-nums text-foreground">
                        {o.product} (×{o.quantity})
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs font-semibold tabular-nums text-foreground">
                        {formatCurrencyLKR(o.orderAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {exportBatches.length > 0 && (
        <Card>
          <CardHeader className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">Recent Export Batches</h3>
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              {exportBatches.length} total
            </span>
          </CardHeader>
          <CardContent className="p-0">
            <div className="max-h-[calc(100vh-340px)] min-h-[240px] overflow-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-border bg-muted/95 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground backdrop-blur-sm">
                  <tr>
                    <th className="px-4 py-2.5">File Name</th>
                    <th className="px-4 py-2.5">Orders</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Exported At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {exportBatches.slice(0, 5).map((batch) => (
                    <tr key={batch.id} className="hover:bg-muted/50">
                      <td className="px-4 py-2.5 text-xs font-medium text-foreground">
                        {batch.fileName}
                      </td>
                      <td className="px-4 py-2.5 text-xs tabular-nums text-foreground">
                        {batch.orderCount}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-muted-foreground">
                        {batch.processingStatus === 'CONFIRMED_PROCESSED' ? 'Processed' : 'Generated'}
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs tabular-nums text-muted-foreground">
                        {formatDateTime(batch.exportedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
