import { useCallback, useEffect, useMemo, useState } from 'react';
import { OrderRecord, OrderStatus, PinStatusResponse } from '@privateprofit/shared';
import { Database } from 'lucide-react';
import { PinLockScreen } from '@/components/auth/PinLockScreen';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { DashboardView } from '@/components/dashboard/DashboardView';
import { ExportExcelView } from '@/components/import-export/ExportExcelView';
import {
  ImportHistoryView,
  ImportOrdersView,
} from '@/components/import-export/ImportOrdersView';
import { NavSectionId } from '@/components/layout/Sidebar';
import { LocationManagementView } from '@/components/locations/LocationManagementView';
import { ProductsView } from '@/components/products/ProductsView';
import { AdvertisingView } from '@/components/finance/AdvertisingView';
import { FinanceEntriesView } from '@/components/finance/FinanceEntriesView';
import { FinanceSettingsView } from '@/components/finance/FinanceSettingsView';
import { ReportsView } from '@/components/finance/ReportsView';
import { StockPurchasesView } from '@/components/finance/StockPurchasesView';
import { SuppliersView } from '@/components/finance/SuppliersView';
import { CreateOrderModal } from '@/components/orders/CreateOrderModal';
import { OrderDetailModal } from '@/components/orders/OrderDetailModal';
import { OrderFilterToolbar } from '@/components/orders/OrderFilterToolbar';
import { OrdersTable } from '@/components/orders/OrdersTable';
import {
  ALL_ORDER_COLUMNS_VISIBLE,
  DEFAULT_ORDER_COLUMN_VISIBILITY,
  loadOrderColumnVisibility,
  loadTableDensity,
  OrderColumnId,
  OrderColumnVisibility,
  saveOrderColumnVisibility,
  saveTableDensity,
  TableDensity,
} from '@/components/orders/orderColumns';
import { ThemeProvider } from '@/hooks/useTheme';
import { SetupWizard } from '@/components/onboarding/SetupWizard';
import { SettingsTab, SettingsView } from '@/components/settings/SettingsView';
import { Button } from '@/components/ui/Button';
import { ToastProvider, useToast } from '@/components/ui/Toast';
import {
  DEFAULT_ORDER_FILTERS,
  OrderUpdatePatch,
  usePrivateProfitStore,
} from '@/hooks/usePrivateProfitStore';
import { AppLayout } from '@/layouts/AppLayout';
import { getRuntimeConfig, saveFinanceSettingsApi } from '@/services/apiClient';

const SECTION_META: Record<NavSectionId, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Live order pipeline summary from your local database',
  },
  import: {
    title: 'Import Orders',
    subtitle: 'Upload Excel / CSV / Numbers files with column mapping',
  },
  'all-orders': {
    title: 'All Orders',
    subtitle: 'Search, filter, prioritize, and inspect all imported customer orders',
  },
  pending: {
    title: 'Pending Orders',
    subtitle: 'Orders awaiting manual customer call confirmation',
  },
  contacting: {
    title: 'Contacting Customer',
    subtitle: 'Orders currently under active call follow-up',
  },
  confirmed: {
    title: 'Confirmed Orders',
    subtitle: 'Verified orders ready for Excel export and dispatch',
  },
  dispatched: {
    title: 'Dispatched Orders',
    subtitle: 'Dispatched orders with recorded stock, income, and expense entries',
  },
  returned: {
    title: 'Returned Orders',
    subtitle: 'Returned COD orders with reversed sales and return courier tracking',
  },
  cancelled: {
    title: 'Cancelled Orders',
    subtitle: 'Preserved cancelled orders and cancellation reasons',
  },
  products: {
    title: 'Products',
    subtitle: 'Manage product unit cost prices (LKR) and stock quantities',
  },
  suppliers: {
    title: 'Suppliers',
    subtitle: 'Manage active and archived suppliers for stock purchases',
  },
  purchases: {
    title: 'Stock Purchases',
    subtitle: 'Record stock purchases and automatically update product cost and stock',
  },
  income: {
    title: 'Income',
    subtitle: 'Record and filter manual income entries and manage income categories',
  },
  expenses: {
    title: 'Expenses',
    subtitle: 'Record and filter expense entries and manage expense categories',
  },
  advertising: {
    title: 'Advertising',
    subtitle: 'Configure daily auto-generated ad spend in Asia/Colombo',
  },
  reports: {
    title: 'Finance Reports',
    subtitle: 'Daily, weekly, and monthly profit, category totals, return loss, and stock value',
  },
  'finance-settings': {
    title: 'Finance Settings',
    subtitle: 'Configure default per-order packaging and shipping/courier costs',
  },
  locations: {
    title: 'Location Management',
    subtitle: 'Manage Sri Lanka Provinces, Districts, and Cities / Towns',
  },
  export: {
    title: 'Export Excel',
    subtitle: 'Export confirmed orders only and track export batches safely',
  },
  'import-history': {
    title: 'Import History',
    subtitle: 'Review past file imports, duplicates, and row counts',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Company profile, auto-refresh, backup, security, and app info',
  },
};

function PrivateProfitWorkspace({ initialUnlocked = false }: { initialUnlocked?: boolean }) {
  const { addToast } = useToast();

  const [pinStatus, setPinStatus] = useState<PinStatusResponse>({
    configured: true,
    locked: !initialUnlocked,
    storageProtected: Boolean(window.privateProfitAPI),
  });
  const [isUnlocked, setIsUnlocked] = useState(initialUnlocked);
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [filters, setFilters] = useState(DEFAULT_ORDER_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [updatingOrderIds, setUpdatingOrderIds] = useState<string[]>([]);
  const [density, setDensity] = useState<TableDensity>(() => loadTableDensity());
  const [columnVisibility, setColumnVisibility] = useState<OrderColumnVisibility>(() =>
    loadOrderColumnVisibility('default'),
  );

  useEffect(() => {
    if (initialUnlocked || !window.privateProfitAPI) return;
    window.privateProfitAPI
      .getPinStatus()
      .then((status) => {
        setPinStatus(status);
        setIsUnlocked(!status.locked);
      })
      .catch(() => {
        // Keep locked safely if status check fails
      });
  }, [initialUnlocked]);

  useEffect(() => {
    if (!isUnlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isUnlocked]);

  const lockedStatusForTab: OrderStatus | null = useMemo(() => {
    switch (activeSection) {
      case 'pending':
        return 'PENDING';
      case 'contacting':
        return 'CONTACTING_CUSTOMER';
      case 'confirmed':
        return 'CONFIRMED';
      case 'dispatched':
        return 'DISPATCHED';
      case 'returned':
        return 'RETURNED';
      case 'cancelled':
        return 'CANCELLED';
      default:
        return null;
    }
  }, [activeSection]);

  const effectiveFilters = useMemo(
    () => (lockedStatusForTab ? { ...filters, status: lockedStatusForTab } : filters),
    [filters, lockedStatusForTab],
  );

  const {
    runtimeConfig,
    backendConnected,
    dbConnected,
    dbMessage,
    orders,
    total,
    totalPages,
    counts,
    products,
    stats,
    locations,
    catalogProducts,
    productByName,
    lowStockThreshold,
    suppliers,
    importBatches,
    exportBatches,
    profile,
    profileLoaded,
    settings,
    setSettings,
    isLoading,
    error,
    lastSyncedAt,
    refreshData,
    createOrder,
    updateOrder,
    returnOrder,
    addLocation,
    toggleLocationActive,
    addCatalogProduct,
    updateCatalogProduct,
    addSupplier,
    updateSupplier,
    backupSqliteDatabase,
    inspectRestoreBackup,
    restoreSqliteDatabase,
    downloadBackup,
    updateProfile,
    uploadProfileLogo,
    deleteProfileLogo,
  } = usePrivateProfitStore(
    effectiveFilters,
    page,
    pageSize,
    isUnlocked,
    Boolean(selectedOrderId || createOrderOpen),
  );

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId],
  );

  const handleSelectSection = useCallback((section: NavSectionId) => {
    setActiveSection(section);
    setPage(1);
  }, []);

  const handleFiltersChange = useCallback((next: typeof DEFAULT_ORDER_FILTERS) => {
    setFilters(next);
    setPage(1);
  }, []);

  const columnUserKey = profile.companyName?.trim() || 'default';

  useEffect(() => {
    setColumnVisibility(loadOrderColumnVisibility(columnUserKey));
  }, [columnUserKey]);

  const handleToggleColumn = useCallback(
    (id: OrderColumnId) => {
      setColumnVisibility((prev) => {
        if (id === 'customerName' || id === 'status') return prev;
        const next = { ...prev, [id]: !prev[id] };
        saveOrderColumnVisibility(next, columnUserKey);
        return next;
      });
    },
    [columnUserKey],
  );

  const handleResetColumns = useCallback(() => {
    const next = { ...DEFAULT_ORDER_COLUMN_VISIBILITY };
    setColumnVisibility(next);
    saveOrderColumnVisibility(next, columnUserKey);
  }, [columnUserKey]);

  const handleShowAllColumns = useCallback(() => {
    const next = { ...ALL_ORDER_COLUMNS_VISIBLE };
    setColumnVisibility(next);
    saveOrderColumnVisibility(next, columnUserKey);
  }, [columnUserKey]);

  const handleChangeDensity = useCallback((next: TableDensity) => {
    setDensity(next);
    saveTableDensity(next);
  }, []);

  const handleCopyPhone = useCallback(
    async (phone: string) => {
      try {
        await navigator.clipboard.writeText(phone);
        addToast({
          type: 'success',
          title: 'Copied',
          description: `${phone} copied to clipboard.`,
        });
      } catch {
        addToast({
          type: 'info',
          title: 'Phone number',
          description: phone,
        });
      }
    },
    [addToast],
  );

  const handleStatusChange = useCallback(
    async (orderId: string, status: OrderStatus) => {
      if (updatingOrderIds.includes(orderId)) return;
      const target = orders.find((o) => o.id === orderId);
      setUpdatingOrderIds((prev) => [...prev, orderId]);
      try {
        await updateOrder(orderId, { status }, target?.version);
        addToast({
          type: 'success',
          title: 'Status updated',
          description: `Order status set to ${status}.`,
        });
      } catch (err) {
        addToast({
          type: 'error',
          title: 'Update failed',
          description: err instanceof Error ? err.message : 'Unable to update status.',
        });
      } finally {
        setUpdatingOrderIds((prev) => prev.filter((id) => id !== orderId));
      }
    },
    [orders, updateOrder, addToast, updatingOrderIds],
  );

  const handleSaveOrder = useCallback(
    async (id: string, patch: OrderUpdatePatch) => {
      const target = orders.find((o) => o.id === id);
      try {
        await updateOrder(id, patch, target?.version);
        addToast({
          type: 'success',
          title: 'Order updated',
          description: patch.status
            ? `Order status is now ${patch.status}.`
            : 'Order details saved to local database.',
        });
      } catch (err) {
        addToast({
          type: 'error',
          title: 'Save failed',
          description: err instanceof Error ? err.message : 'Unable to save order changes.',
        });
        throw err;
      }
    },
    [orders, updateOrder, addToast],
  );

  const handleRefresh = useCallback(async () => {
    await refreshData(false);
    addToast({
      type: 'info',
      title: 'Refreshed',
      description: 'Reloaded latest order updates.',
    });
  }, [refreshData, addToast]);

  const handleUnlock = useCallback(async (pin: string) => {
    if (window.privateProfitAPI) {
      const res = await window.privateProfitAPI.verifyPin(pin);
      if (res.ok) {
        setIsUnlocked(true);
        setPinStatus((prev) => ({ ...prev, locked: false, configured: true }));
      }
      return res;
    }

    if (pin === '1234') {
      setIsUnlocked(true);
      return { ok: true };
    }
    return { ok: false, error: 'Incorrect PIN.' };
  }, []);

  const handleSetupPin = useCallback(async (pin: string) => {
    if (window.privateProfitAPI) {
      const res = await window.privateProfitAPI.setupPin(pin);
      if (res.ok) {
        setIsUnlocked(true);
        setPinStatus((prev) => ({ ...prev, locked: false, configured: true }));
      }
      return res;
    }
    setIsUnlocked(true);
    return { ok: true };
  }, []);

  const handleLockApp = useCallback(async () => {
    if (window.privateProfitAPI) {
      await window.privateProfitAPI.lockSession();
    }
    setIsUnlocked(false);
  }, []);

  const handleCompleteWizard = useCallback(
    async (payload: {
      companyName: string;
      logoDataUrl: string | null;
      packagingCostCents: number;
      shippingFeeCents: number;
    }) => {
      if (payload.logoDataUrl) {
        await uploadProfileLogo(payload.logoDataUrl);
      }
      if (payload.packagingCostCents > 0 || payload.shippingFeeCents > 0) {
        const cfg = runtimeConfig ?? (await getRuntimeConfig());
        await saveFinanceSettingsApi(cfg, {
          packagingCostCents: payload.packagingCostCents,
          shippingFeeCents: payload.shippingFeeCents,
        });
      }
      await updateProfile(payload.companyName, true);
      addToast({
        type: 'success',
        title: 'Setup complete',
        description: `Welcome to ${payload.companyName}!`,
      });
    },
    [uploadProfileLogo, runtimeConfig, updateProfile, addToast],
  );

  if (!isUnlocked && (settings.pinLockEnabled || Boolean(window.privateProfitAPI))) {
    if (!pinStatus.configured && window.privateProfitAPI) {
      return (
        <SetupWizard
          needsPinSetup={true}
          onSetupPin={handleSetupPin}
          onComplete={handleCompleteWizard}
        />
      );
    }
    return (
      <PinLockScreen
        mode={pinStatus.configured ? 'unlock' : 'setup'}
        storageProtected={pinStatus.storageProtected}
        onUnlock={handleUnlock}
        onSetupPin={handleSetupPin}
        isBrowserPreview={!window.privateProfitAPI}
      />
    );
  }

  if (profileLoaded && !profile.wizardCompleted) {
    return (
      <SetupWizard
        needsPinSetup={false}
        onSetupPin={handleSetupPin}
        onComplete={handleCompleteWizard}
      />
    );
  }

  const meta = SECTION_META[activeSection];
  const isOrderTableSection =
    activeSection === 'all-orders' ||
    activeSection === 'pending' ||
    activeSection === 'contacting' ||
    activeSection === 'confirmed' ||
    activeSection === 'dispatched' ||
    activeSection === 'returned' ||
    activeSection === 'cancelled';

  return (
    <AppLayout
      activeSection={activeSection}
      onSelectSection={handleSelectSection}
      counts={counts}
      title={meta.title}
      subtitle={meta.subtitle}
      companyName={profile.companyName}
      companyLogoUrl={profile.logoDataUrl}
      onOpenAbout={() => {
        setActiveSection('settings');
        setSettingsTab('about');
      }}
      backendConnected={backendConnected}
      dbConnected={dbConnected}
      isRefreshing={isLoading}
      lastSyncedAt={lastSyncedAt}
      onRefresh={() => void handleRefresh()}
      onLockApp={() => void handleLockApp()}
      onOpenCommandPalette={() => setCommandPaletteOpen(true)}
    >
      {!dbConnected && activeSection !== 'settings' && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-border bg-warning-soft p-4 text-sm text-foreground">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 shrink-0 text-warning" />
            <div>
              <p className="font-semibold">Database Connection Issue</p>
              <p className="text-xs text-muted-foreground">{dbMessage}</p>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={() => handleSelectSection('settings')}>
            Open Settings
          </Button>
        </div>
      )}

      {activeSection === 'dashboard' && (
        <DashboardView
          stats={stats}
          orders={orders}
          runtimeConfig={runtimeConfig}
          dbConnected={dbConnected}
          onNavigate={handleSelectSection}
          onQuickFilter={({ status = 'ALL', priority = 'ALL' }) => {
            setFilters({ ...DEFAULT_ORDER_FILTERS, status, priority });
            setPage(1);
            setActiveSection('all-orders');
          }}
          onSelectOrder={(order: OrderRecord) => setSelectedOrderId(order.id)}
        />
      )}

      {isOrderTableSection && (
        <div className="space-y-4">
          <OrderFilterToolbar
            title={meta.title}
            filters={effectiveFilters}
            onChange={handleFiltersChange}
            onReset={() => handleFiltersChange(DEFAULT_ORDER_FILTERS)}
            locations={locations}
            products={products}
            productStockByName={productByName}
            hideStatusFilter={Boolean(lockedStatusForTab)}
            columnVisibility={columnVisibility}
            onToggleColumn={handleToggleColumn}
            onResetColumns={handleResetColumns}
            onShowAllColumns={handleShowAllColumns}
            density={density}
            onChangeDensity={handleChangeDensity}
            onAddOrder={() => setCreateOrderOpen(true)}
            addOrderDisabled={!dbConnected}
          />
          <OrdersTable
            orders={orders}
            total={total}
            page={page}
            pageSize={pageSize}
            totalPages={totalPages}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
            isLoading={isLoading}
            error={error}
            onRetry={() => void handleRefresh()}
            onResetFilters={() => handleFiltersChange(DEFAULT_ORDER_FILTERS)}
            onImportOrders={() => handleSelectSection('import')}
            onSelectOrder={(order) => setSelectedOrderId(order.id)}
            onChangeStatus={(id, status) => void handleStatusChange(id, status)}
            onCopyPhone={(phone) => void handleCopyPhone(phone)}
            updatingOrderIds={updatingOrderIds}
            selectedOrderId={selectedOrderId}
            columnVisibility={columnVisibility}
            density={density}
            productStockByName={productByName}
            lowStockThreshold={lowStockThreshold}
          />
        </div>
      )}

      {activeSection === 'import' && (
        <ImportOrdersView
          defaultPriority={settings.defaultPriority}
          dbConnected={dbConnected}
          runtimeConfig={runtimeConfig}
          onImportSuccess={() => refreshData(false)}
          onNavigateOrders={() => handleSelectSection('all-orders')}
          onNavigateHistory={() => handleSelectSection('import-history')}
          onToast={(type, title, description) =>
            addToast({ type, title, description })
          }
        />
      )}

      {activeSection === 'import-history' && <ImportHistoryView batches={importBatches} />}

      {activeSection === 'locations' && (
        <LocationManagementView
          locations={locations}
          onAddLocation={(province, district, city) => {
            addLocation(province, district, city)
              .then(() =>
                addToast({
                  type: 'success',
                  title: 'Location saved',
                  description: `${province} → ${district} → ${city}`,
                }),
              )
              .catch((err) =>
                addToast({
                  type: 'error',
                  title: 'Unable to save location',
                  description: err instanceof Error ? err.message : 'Request failed.',
                }),
              );
          }}
          onToggleActive={(id) => {
            toggleLocationActive(id).catch((err) =>
              addToast({
                type: 'error',
                title: 'Update failed',
                description: err instanceof Error ? err.message : 'Unable to update location.',
              }),
            );
          }}
        />
      )}

      {activeSection === 'export' && (
        <ExportExcelView
          dbConnected={dbConnected}
          runtimeConfig={runtimeConfig}
          exportBatches={exportBatches}
          onRefreshStore={() => refreshData(false)}
          onToast={(type, title, description) =>
            addToast({ type, title, description })
          }
        />
      )}

      {activeSection === 'products' && (
        <ProductsView
          runtimeConfig={runtimeConfig}
          products={catalogProducts}
          onCreateProduct={async (payload) => {
            try {
              await addCatalogProduct(payload);
              addToast({
                type: 'success',
                title: 'Product added',
                description: `${payload.name} saved to catalog.`,
              });
            } catch (err) {
              addToast({
                type: 'error',
                title: 'Unable to add product',
                description: err instanceof Error ? err.message : 'Request failed.',
              });
              throw err;
            }
          }}
          onUpdateProduct={async (id, patch) => {
            try {
              await updateCatalogProduct(id, patch);
              addToast({
                type: 'success',
                title: 'Product updated',
                description: 'Product cost and stock saved.',
              });
            } catch (err) {
              addToast({
                type: 'error',
                title: 'Unable to update product',
                description: err instanceof Error ? err.message : 'Request failed.',
              });
              throw err;
            }
          }}
        />
      )}

      {activeSection === 'suppliers' && (
        <SuppliersView
          suppliers={suppliers}
          onCreateSupplier={async (payload) => {
            try {
              await addSupplier(payload);
              addToast({
                type: 'success',
                title: 'Supplier added',
                description: `${payload.name} saved.`,
              });
            } catch (err) {
              addToast({
                type: 'error',
                title: 'Unable to add supplier',
                description: err instanceof Error ? err.message : 'Request failed.',
              });
              throw err;
            }
          }}
          onUpdateSupplier={async (id, patch) => {
            try {
              await updateSupplier(id, patch);
              addToast({
                type: 'success',
                title: 'Supplier updated',
                description: 'Supplier details saved.',
              });
            } catch (err) {
              addToast({
                type: 'error',
                title: 'Unable to update supplier',
                description: err instanceof Error ? err.message : 'Request failed.',
              });
              throw err;
            }
          }}
        />
      )}

      {activeSection === 'purchases' && (
        <StockPurchasesView
          runtimeConfig={runtimeConfig}
          products={catalogProducts}
          suppliers={suppliers}
          onPurchaseCreated={() => refreshData(false)}
          onToast={(type, title, description) => addToast({ type, title, description })}
        />
      )}

      {activeSection === 'income' && (
        <FinanceEntriesView
          key="INCOME"
          type="INCOME"
          runtimeConfig={runtimeConfig}
          onToast={(type, title, description) => addToast({ type, title, description })}
        />
      )}

      {activeSection === 'expenses' && (
        <FinanceEntriesView
          key="EXPENSE"
          type="EXPENSE"
          runtimeConfig={runtimeConfig}
          onToast={(type, title, description) => addToast({ type, title, description })}
        />
      )}

      {activeSection === 'advertising' && (
        <AdvertisingView
          runtimeConfig={runtimeConfig}
          onToast={(type, title, description) => addToast({ type, title, description })}
        />
      )}

      {activeSection === 'reports' && (
        <ReportsView
          runtimeConfig={runtimeConfig}
          dbConnected={dbConnected}
          companyName={profile.companyName}
        />
      )}

      {activeSection === 'finance-settings' && (
        <FinanceSettingsView
          runtimeConfig={runtimeConfig}
          onToast={(type, title, description) => addToast({ type, title, description })}
        />
      )}

      {activeSection === 'settings' && (
        <SettingsView
          settings={settings}
          onUpdateSettings={(next) => {
            setSettings(next);
            addToast({
              type: 'success',
              title: 'Settings updated',
              description: 'Preferences applied to your workspace.',
            });
          }}
          runtimeConfig={runtimeConfig}
          dbConnected={dbConnected}
          profile={profile}
          activeTab={settingsTab}
          onChangeTab={setSettingsTab}
          onUpdateProfile={async (name) => {
            await updateProfile(name);
          }}
          onUploadLogo={async (dataUrl) => {
            await uploadProfileLogo(dataUrl);
          }}
          onDeleteLogo={async () => {
            await deleteProfileLogo();
          }}
          onLockNow={() => void handleLockApp()}
          onBackupDatabase={async (destinationPath) => {
            try {
              const res = await backupSqliteDatabase(destinationPath);
              addToast({
                type: 'success',
                title: 'Database backup saved',
                description: `Saved backup to ${res.filePath}.`,
              });
            } catch (err) {
              addToast({
                type: 'error',
                title: 'Backup failed',
                description: err instanceof Error ? err.message : 'Unable to save database backup.',
              });
            }
          }}
          onInspectRestoreBackup={inspectRestoreBackup}
          onRestoreDatabase={async (filePath) => {
            const res = await restoreSqliteDatabase(filePath);
            addToast({
              type: 'success',
              title: 'Database restored',
              description: `Restored from backup. Safety copy saved to ${res.safetyBackupPath}.`,
            });
          }}
          onDownloadBackup={async () => {
            try {
              await downloadBackup();
              addToast({
                type: 'success',
                title: 'Backup downloaded',
                description: 'JSON snapshot saved locally.',
              });
            } catch (err) {
              addToast({
                type: 'error',
                title: 'Backup failed',
                description: err instanceof Error ? err.message : 'Unable to export backup.',
              });
            }
          }}
          onChangePin={async (curr, next) => {
            if (!window.privateProfitAPI) return { ok: false, error: 'Available in desktop app only.' };
            return window.privateProfitAPI.changePin(curr, next);
          }}
          locations={locations}
          onAddLocation={(province, district, city) => {
            addLocation(province, district, city)
              .then(() =>
                addToast({
                  type: 'success',
                  title: 'Location saved',
                  description: `${province} → ${district} → ${city}`,
                }),
              )
              .catch((err) =>
                addToast({
                  type: 'error',
                  title: 'Unable to save location',
                  description: err instanceof Error ? err.message : 'Request failed.',
                }),
              );
          }}
          onToggleLocationActive={(id) => {
            toggleLocationActive(id).catch((err) =>
              addToast({
                type: 'error',
                title: 'Update failed',
                description: err instanceof Error ? err.message : 'Unable to update location.',
              }),
            );
          }}
          onToast={(type, title, description) => addToast({ type, title, description })}
        />
      )}

      <OrderDetailModal
        order={selectedOrder}
        locations={locations}
        runtimeConfig={runtimeConfig}
        onClose={() => setSelectedOrderId(null)}
        onSave={(id, patch) => handleSaveOrder(id, patch)}
        onReturnOrder={async (id, payload) => {
          await returnOrder(id, payload);
          addToast({
            type: 'success',
            title: 'Order marked as returned',
            description: `Return (${payload.condition === 'RESELLABLE' ? 'Resellable' : 'Damaged'}) recorded.`,
          });
        }}
        onCopyPhone={(phone) => void handleCopyPhone(phone)}
      />

      <CreateOrderModal
        open={createOrderOpen}
        onClose={() => setCreateOrderOpen(false)}
        locations={locations}
        products={catalogProducts}
        defaultPriority={settings.defaultPriority}
        onCreate={async (payload) => {
          try {
            await createOrder(payload);
            addToast({
              type: 'success',
              title: 'Order created',
              description: `Saved ${payload.orderId} to local database.`,
            });
          } catch (err) {
            addToast({
              type: 'error',
              title: 'Creation failed',
              description: err instanceof Error ? err.message : 'Unable to create order.',
            });
            throw err;
          }
        }}
      />
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onNavigate={handleSelectSection}
        onCreateOrder={() => setCreateOrderOpen(true)}
        onRefresh={() => void handleRefresh()}
        onLockApp={() => void handleLockApp()}
      />
    </AppLayout>
  );
}

export function App({ initialUnlocked = false }: { initialUnlocked?: boolean }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <PrivateProfitWorkspace initialUnlocked={initialUnlocked} />
      </ToastProvider>
    </ThemeProvider>
  );
}

export default App;
