import { ChangeEvent, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FolderOpen,
  History,
  ListOrdered,
  Save,
  Upload,
} from 'lucide-react';
import {
  DesktopRuntimeConfig,
  ImportBatchRecord,
  ImportColumnMapping,
  ImportCommitResponse,
  ImportFieldKey,
  ImportInspectResponse,
  ImportPreviewResponse,
  OrderPriority,
} from '@privateprofit/shared';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/FormControls';
import {
  commitImportApi,
  getRuntimeConfig,
  inspectImportFileApi,
  previewImportApi,
  saveMappingPresetApi,
  stageImportFileApi,
} from '@/services/apiClient';
import { formatCurrencyLKR, formatDateTime } from '@/utils/formatters';

interface ImportOrdersViewProps {
  defaultPriority: OrderPriority;
  dbConnected: boolean;
  runtimeConfig: DesktopRuntimeConfig | null;
  onImportSuccess: () => Promise<void>;
  onNavigateOrders: () => void;
  onNavigateHistory: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

const TARGET_FIELDS: { key: ImportFieldKey; label: string; required?: boolean; hint: string }[] = [
  { key: 'orderId', label: 'Order / Lead ID', required: true, hint: 'e.g. lead_id, Order Number' },
  { key: 'customerName', label: 'Customer Name', required: true, hint: 'e.g. Name, Customer Name' },
  { key: 'phoneNumber', label: 'Primary Phone', required: true, hint: 'e.g. Phone number' },
  { key: 'secondaryPhoneNumber', label: 'Secondary Phone', hint: 'e.g. Work phone number' },
  { key: 'address', label: 'Delivery Address', required: true, hint: 'e.g. Address' },
  { key: 'province', label: 'Province', hint: 'Optional — auto-inferred if city matches' },
  { key: 'district', label: 'District', hint: 'Optional — auto-inferred from address' },
  { key: 'city', label: 'City / Town', hint: 'Optional — auto-inferred from address' },
  { key: 'product', label: 'Product / Campaign', hint: 'e.g. campaign_name or use Default Product' },
  { key: 'quantity', label: 'Quantity', hint: 'Defaults to 1 if unmapped' },
  { key: 'orderAmount', label: 'Order Amount (LKR)', hint: 'Defaults to 0 if unmapped' },
  { key: 'notes', label: 'Notes / Overview', hint: 'e.g. AI-generated overview, Remarks' },
];

export function ImportOrdersView({
  defaultPriority,
  dbConnected,
  runtimeConfig,
  onImportSuccess,
  onNavigateOrders,
  onNavigateHistory,
  onToast,
}: ImportOrdersViewProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [manualFilePath, setManualFilePath] = useState('');
  const [inspectData, setInspectData] = useState<ImportInspectResponse | null>(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [mapping, setMapping] = useState<ImportColumnMapping>({});
  const [defaultProduct, setDefaultProduct] = useState('Lead Order');
  const [presetName, setPresetName] = useState('');
  const [previewData, setPreviewData] = useState<ImportPreviewResponse | null>(null);
  const [previewFilter, setPreviewFilter] = useState<'ALL' | 'VALID' | 'INVALID' | 'DUPLICATE'>('ALL');
  const [commitResult, setCommitResult] = useState<ImportCommitResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const inspectFile = async (filePath: string, sheet?: string) => {
    if (!filePath.trim()) return;
    setBusy(true);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const res = await inspectImportFileApi(cfg, filePath.trim(), sheet);
      setInspectData(res);
      setSelectedSheet(res.selectedSheet);
      setMapping(res.suggestedMapping);
      setStep(2);
    } catch (err) {
      onToast(
        'error',
        'Failed to inspect file',
        err instanceof Error ? err.message : 'Unable to read spreadsheet.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleBrowseClick = async () => {
    if (window.privateProfitAPI) {
      const picked = await window.privateProfitAPI.selectImportFile();
      if (picked.canceled || !picked.filePath) return;
      setManualFilePath(picked.filePath);
      await inspectFile(picked.filePath);
      return;
    }
    fileInputRef.current?.click();
  };

  const handleBrowserFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      const contentBase64 = btoa(binary);
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const staged = await stageImportFileApi(cfg, file.name, contentBase64);
      setManualFilePath(staged.filePath);
      await inspectFile(staged.filePath);
    } catch (err) {
      onToast(
        'error',
        'Failed to load selected file',
        err instanceof Error ? err.message : 'Unable to read spreadsheet.',
      );
      setBusy(false);
    }
  };

  const handleSavePreset = async () => {
    if (!presetName.trim() || !inspectData) return;
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const saved = await saveMappingPresetApi(cfg, {
        name: presetName.trim(),
        sheetName: selectedSheet,
        mapping,
      });
      setInspectData({
        ...inspectData,
        presets: [saved, ...inspectData.presets.filter((p) => p.id !== saved.id)],
      });
      setPresetName('');
      onToast('success', 'Mapping preset saved', `"${saved.name}" can now be reused.`);
    } catch (err) {
      onToast(
        'error',
        'Failed to save preset',
        err instanceof Error ? err.message : 'Error saving preset.',
      );
    }
  };

  const handleGeneratePreview = async () => {
    if (!inspectData) return;
    setBusy(true);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const preview = await previewImportApi(cfg, {
        filePath: inspectData.filePath,
        sheetName: selectedSheet,
        mapping,
        defaultProduct,
        defaultPriority,
      });
      setPreviewData(preview);
      setPreviewFilter('ALL');
      setStep(3);
    } catch (err) {
      onToast(
        'error',
        'Preview failed',
        err instanceof Error ? err.message : 'Unable to validate rows.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCommitImport = async () => {
    if (!inspectData) return;
    setBusy(true);
    try {
      const cfg = runtimeConfig ?? (await getRuntimeConfig());
      const result = await commitImportApi(cfg, {
        filePath: inspectData.filePath,
        sheetName: selectedSheet,
        mapping,
        defaultProduct,
        defaultPriority,
      });
      setCommitResult(result);
      setStep(4);
      await onImportSuccess();
      onToast(
        'success',
        'Import complete',
        `Imported ${result.importedCount} orders into the local database.`,
      );
    } catch (err) {
      onToast(
        'error',
        'Import failed',
        err instanceof Error ? err.message : 'Unable to commit import.',
      );
    } finally {
      setBusy(false);
    }
  };

  const resetWizard = () => {
    setStep(1);
    setInspectData(null);
    setPreviewData(null);
    setCommitResult(null);
    setManualFilePath('');
  };

  const visiblePreviewRows =
    previewData?.rows.filter((r) => previewFilter === 'ALL' || r.status === previewFilter) ?? [];

  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-4">
        {[
          { num: 1, title: 'Select File', desc: '.numbers, .xlsx, .xls, .csv' },
          { num: 2, title: 'Sheet & Mapping', desc: 'Map columns & defaults' },
          { num: 3, title: 'Preview & Validate', desc: 'Check errors & duplicates' },
          { num: 4, title: 'Import Result', desc: 'Saved to local database' },
        ].map((item) => (
          <div
            key={item.num}
            className={`rounded-xl border p-3.5 transition-colors ${
              step === item.num
                ? 'border-brand-border bg-brand-soft'
                : step > item.num
                  ? 'border-success-border bg-success-soft'
                  : 'border-border bg-surface'
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Step {item.num}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-foreground">{item.title}</p>
            <p className="text-xs text-muted-foreground">{item.desc}</p>
          </div>
        ))}
      </div>

      {step === 1 && (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">Lead form / Excel import</h2>
              <p className="text-xs text-muted-foreground">
                Supports Apple Numbers (<code>.numbers</code>), Excel (<code>.xlsx</code>,{' '}
                <code>.xls</code>), and CSV (<code>.csv</code>). Raw files are parsed locally and never
                stored in the database.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={onNavigateHistory}>
              <History className="h-3.5 w-3.5" />
              Import History
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".numbers,.xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => void handleBrowserFileSelected(e)}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => void handleBrowseClick()} disabled={busy || !dbConnected}>
                <FolderOpen className="h-4 w-4" />
                Browse File...
              </Button>
              <div className="flex flex-1 min-w-[260px] gap-2">
                <Input
                  value={manualFilePath}
                  onChange={(e) => setManualFilePath(e.target.value)}
                  placeholder="Or paste local file path (e.g., C:\\Orders\\orders.xlsx)"
                />
                <Button
                  variant="outline"
                  onClick={() => void inspectFile(manualFilePath)}
                  disabled={busy || !dbConnected || !manualFilePath.trim()}
                >
                  <Upload className="h-4 w-4" />
                  Inspect
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 2 && inspectData && (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Configure Worksheet &amp; Column Mapping — {inspectData.fileName}
              </h2>
              <p className="text-xs text-muted-foreground tabular-nums">
                {inspectData.totalRows} data rows detected. Required fields are marked with *.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={resetWizard}>
              Choose Different File
            </Button>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="text-xs font-semibold text-muted-foreground">Worksheet</label>
                <Select
                  value={selectedSheet}
                  onChange={(e) => void inspectFile(inspectData.filePath, e.target.value)}
                  className="mt-1"
                >
                  {inspectData.sheets.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <label className="text-xs font-semibold text-muted-foreground">
                  Default Product (if unmapped)
                </label>
                <Input
                  value={defaultProduct}
                  onChange={(e) => setDefaultProduct(e.target.value)}
                  className="mt-1"
                />
              </div>
            </div>

            {inspectData.presets.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/60 p-3 text-xs">
                <span className="font-semibold text-foreground">Load Saved Preset:</span>
                {inspectData.presets.map((preset) => (
                  <Button
                    key={preset.id}
                    variant="outline"
                    size="sm"
                    onClick={() => setMapping(preset.mapping)}
                  >
                    {preset.name}
                  </Button>
                ))}
              </div>
            )}

            <div className="grid gap-3 md:grid-cols-2">
              {TARGET_FIELDS.map((field) => (
                <div
                  key={field.key}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/40 p-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">
                      {field.label} {field.required && <span className="text-destructive">*</span>}
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">{field.hint}</p>
                  </div>
                  <Select
                    aria-label={`Map ${field.label}`}
                    value={mapping[field.key] ?? ''}
                    onChange={(e) =>
                      setMapping((prev) => ({
                        ...prev,
                        [field.key]: e.target.value || undefined,
                      }))
                    }
                    className="w-52 shrink-0 text-xs"
                  >
                    <option value="">— Not Mapped —</option>
                    {inspectData.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </Select>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <div className="flex items-center gap-2">
                <Input
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name (e.g., Lead Form)"
                  className="h-8 w-56 text-xs"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleSavePreset()}
                  disabled={!presetName.trim()}
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Preset
                </Button>
              </div>

              <Button onClick={() => void handleGeneratePreview()} disabled={busy}>
                <FileSpreadsheet className="h-4 w-4" />
                {busy ? 'Validating...' : 'Preview & Validate Rows'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 3 && previewData && (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                Import Validation Summary — {previewData.fileName}
              </h2>
              <p className="text-xs text-muted-foreground">
                Review valid, invalid, and duplicate rows before confirming. Existing orders are
                never overwritten silently.
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setStep(2)}>
                Back to Mapping
              </Button>
              <Button
                variant="success"
                size="sm"
                onClick={() => void handleCommitImport()}
                disabled={busy || previewData.validCount === 0}
              >
                <Database className="h-4 w-4" />
                {busy ? 'Importing...' : `Confirm & Import ${previewData.validCount} Valid Orders`}
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setPreviewFilter('ALL')}
                className="rounded-lg border border-border bg-muted/50 p-3 text-left transition-colors hover:bg-muted"
              >
                <p className="text-xs text-muted-foreground">Total Non-Empty Rows</p>
                <p className="text-xl font-bold text-foreground tabular-nums">
                  {previewData.totalRows}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setPreviewFilter('VALID')}
                className="rounded-lg border border-success-border bg-success-soft p-3 text-left transition-opacity hover:opacity-90"
              >
                <p className="text-xs text-success">Valid (Will Import)</p>
                <p className="text-xl font-bold text-success tabular-nums">
                  {previewData.validCount}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setPreviewFilter('INVALID')}
                className="rounded-lg border border-destructive-border bg-destructive-soft p-3 text-left transition-opacity hover:opacity-90"
              >
                <p className="text-xs text-destructive">Invalid (Skipped)</p>
                <p className="text-xl font-bold text-destructive tabular-nums">
                  {previewData.invalidCount}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setPreviewFilter('DUPLICATE')}
                className="rounded-lg border border-warning-border bg-warning-soft p-3 text-left transition-opacity hover:opacity-90"
              >
                <p className="text-xs text-warning">Duplicates (Skipped)</p>
                <p className="text-xl font-bold text-warning tabular-nums">
                  {previewData.duplicateCount}
                </p>
              </button>
            </div>

            {previewData.emptyRowsSkipped > 0 && (
              <p className="text-xs text-muted-foreground tabular-nums">
                Skipped {previewData.emptyRowsSkipped} blank row(s).
              </p>
            )}

            <div className="max-h-[420px] overflow-auto rounded-lg border border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 border-b border-border bg-muted/90 font-semibold uppercase text-muted-foreground backdrop-blur-sm">
                  <tr>
                    <th className="px-3 py-2.5">Row</th>
                    <th className="px-3 py-2.5">Check</th>
                    <th className="px-3 py-2.5">Order / Lead ID</th>
                    <th className="px-3 py-2.5">Customer</th>
                    <th className="px-3 py-2.5">Phone</th>
                    <th className="px-3 py-2.5">District / City</th>
                    <th className="px-3 py-2.5">Product &amp; Amount</th>
                    <th className="px-3 py-2.5">Reason / Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {visiblePreviewRows.map((row) => (
                    <tr key={row.rowNumber} className="hover:bg-muted/50">
                      <td className="px-3 py-2 font-mono tabular-nums">{row.rowNumber}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex rounded-md border px-2 py-0.5 font-semibold ${
                            row.status === 'VALID'
                              ? 'border-success-border bg-success-soft text-success'
                              : row.status === 'DUPLICATE'
                                ? 'border-warning-border bg-warning-soft text-warning'
                                : 'border-destructive-border bg-destructive-soft text-destructive'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums">{row.orderId || '—'}</td>
                      <td className="px-3 py-2 font-medium text-foreground">
                        {row.customerName || '—'}
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums">
                        {row.phoneNumber || '—'}
                      </td>
                      <td className="px-3 py-2">
                        {row.district} / {row.city}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        {row.product} (×{row.quantity}) • {formatCurrencyLKR(row.orderAmount)}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {row.errors.length > 0
                          ? row.errors.join('; ')
                          : row.duplicateReason ?? 'Ready'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 4 && commitResult && (
        <Card>
          <CardContent className="p-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-success" />
            <h2 className="mt-3 text-xl font-bold text-foreground">Import Completed</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Saved <span className="font-semibold text-foreground">{commitResult.importedCount}</span> new orders
              from <span className="font-mono text-foreground">{commitResult.batch.sourceFilename}</span> into
              the local database.
            </p>
            <div className="mx-auto mt-4 flex max-w-md justify-center gap-6 text-xs text-muted-foreground tabular-nums">
              <span>Invalid skipped: {commitResult.skippedInvalidCount}</span>
              <span>Duplicates skipped: {commitResult.skippedDuplicateCount}</span>
            </div>
            {(commitResult.skippedInvalidCount > 0 || commitResult.skippedDuplicateCount > 0) && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-warning">
                <AlertTriangle className="h-3.5 w-3.5" />
                Skipped rows were logged in Import History without modifying existing orders.
              </p>
            )}
            <div className="mt-6 flex justify-center gap-3">
              <Button onClick={onNavigateOrders}>
                <ListOrdered className="h-4 w-4" />
                View All Orders
              </Button>
              <Button variant="outline" onClick={onNavigateHistory}>
                <History className="h-4 w-4" />
                Import History
              </Button>
              <Button variant="ghost" onClick={resetWizard}>
                Import Another File
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function ImportHistoryView({ batches }: { batches: ImportBatchRecord[] }) {
  return (
    <Card>
      <CardHeader>
        <h2 className="text-base font-semibold text-foreground">Import Batch History</h2>
        <p className="text-xs text-muted-foreground">
          Audit log of imported order files (original files are not stored in the database).
        </p>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b border-border bg-muted/70 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Import Date</th>
                <th className="px-4 py-3">Source Filename</th>
                <th className="px-4 py-3">Sheet</th>
                <th className="px-4 py-3">Total Rows</th>
                <th className="px-4 py-3">Imported</th>
                <th className="px-4 py-3">Failed</th>
                <th className="px-4 py-3">Duplicates</th>
                <th className="px-4 py-3">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {batches.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-xs text-muted-foreground">
                    No files have been imported yet.
                  </td>
                </tr>
              ) : (
                batches.map((b) => (
                  <tr key={b.id} className="hover:bg-muted/50">
                    <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                      {formatDateTime(b.importedAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-foreground">
                      {b.sourceFilename}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{b.sheetName}</td>
                    <td className="px-4 py-3 text-xs font-medium tabular-nums">{b.totalRows}</td>
                    <td className="px-4 py-3 text-xs font-semibold text-success tabular-nums">
                      {b.importedCount}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-destructive tabular-nums">
                      {b.failedCount}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-warning tabular-nums">
                      {b.duplicateCount}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                        {b.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
