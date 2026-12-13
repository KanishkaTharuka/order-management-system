import { useCallback, useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import {
  DesktopRuntimeConfig,
  ExportBatchRecord,
  OrderRecord,
} from '@toms/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import {
  fetchEligibleExportsApi,
  generateExportApi,
  getRuntimeConfig,
} from '@/services/apiClient';
import { formatCurrencyLKR } from '@/utils/formatters';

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
  onRefreshStore,
  onToast,
}: ExportExcelViewProps) {
  const [eligibleOrders, setEligibleOrders] = useState<OrderRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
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
  }, [atlasConnected, runtimeConfig, onToast]);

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
      const defaultName = `TOMS_Confirmed_Orders_${dateStr}.xlsx`;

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
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Export Confirmed Orders (.xlsx)
          </h2>
          <p className="text-xs text-slate-500">
            Select confirmed orders and download as an Excel / Apple Numbers compatible spreadsheet.
          </p>
        </div>

        <Button
          onClick={() => void handleExport()}
          disabled={exporting || selectedIds.size === 0 || !atlasConnected}
        >
          <Download className="h-4 w-4" />
          {exporting ? 'Downloading...' : `Download Selected (${selectedIds.size})`}
        </Button>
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
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eligibleOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                      No confirmed orders found.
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
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
