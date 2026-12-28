// Legacy localStorage key prefixes/names preserved strictly for one-time migration.
const MIGRATION_FLAG_KEY = 'privateprofit_ls_migrated_v1';

const EXACT_KEY_MAP: ReadonlyArray<readonly [string, string]> = [
  ['toms_theme_mode', 'privateprofit_theme_mode'],
  ['toms_color_rows_by_status_v1', 'privateprofit_color_rows_by_status_v1'],
  ['toms_sidebar_collapsed', 'privateprofit_sidebar_collapsed'],
  ['toms.workspace.settings.v1', 'privateprofit.workspace.settings.v1'],
  ['toms_orders_filters_open_v1', 'privateprofit_orders_filters_open_v1'],
  ['toms_orders_density_v1', 'privateprofit_orders_density_v1'],
];

const LEGACY_COLUMN_PREFIX = 'toms_orders_columns_v1:';
const NEW_COLUMN_PREFIX = 'privateprofit_orders_columns_v1:';

export function migrateLegacyLocalStorage(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (window.localStorage.getItem(MIGRATION_FLAG_KEY) === '1') return;

    for (const [oldKey, newKey] of EXACT_KEY_MAP) {
      const oldVal = window.localStorage.getItem(oldKey);
      if (oldVal !== null && window.localStorage.getItem(newKey) === null) {
        window.localStorage.setItem(newKey, oldVal);
      }
    }

    const keysToMigrate: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(LEGACY_COLUMN_PREFIX)) {
        keysToMigrate.push(key);
      }
    }
    for (const oldKey of keysToMigrate) {
      const suffix = oldKey.slice(LEGACY_COLUMN_PREFIX.length);
      const newKey = `${NEW_COLUMN_PREFIX}${suffix}`;
      const oldVal = window.localStorage.getItem(oldKey);
      if (oldVal !== null && window.localStorage.getItem(newKey) === null) {
        window.localStorage.setItem(newKey, oldVal);
      }
    }

    window.localStorage.setItem(MIGRATION_FLAG_KEY, '1');
  } catch {
    // Ignore storage access errors
  }
}
