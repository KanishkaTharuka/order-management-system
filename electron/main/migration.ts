import fs from 'fs';
import path from 'path';
import { app } from 'electron';

// Legacy app/folder names preserved strictly for one-time migration of existing installs.
const LEGACY_APP_NAMES = ['toms-monorepo', 'TOMS - TikTok Order Management', 'TOMS'] as const;
const LEGACY_DB_BASENAME = 'toms.db';
const NEW_DB_BASENAME = 'privateprofit.db';
const LEGACY_SECURITY_FILENAME = 'toms-security.json';
const NEW_SECURITY_FILENAME = 'privateprofit-security.json';
const LOGO_FILENAMES = ['company-logo.png', 'company-logo.jpg'] as const;

function copyIfMissing(src: string, dest: string, label: string): boolean {
  if (!fs.existsSync(src) || fs.existsSync(dest)) {
    return false;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.log(`[PrivateProfit Migration] Copied ${label} from "${src}" to "${dest}".`);
  return true;
}

/**
 * Copies legacy database, security PIN file, and company logo from previous userData
 * directories into the current PrivateProfit userData directory without deleting or
 * overwriting existing files.
 */
export function migrateLegacyUserData(): void {
  const newUserData = app.getPath('userData');
  const appDataRoot = app.getPath('appData');

  const candidateDirs = [
    newUserData,
    ...LEGACY_APP_NAMES.map((name) => path.join(appDataRoot, name)),
  ].filter((dir, idx, arr) => arr.indexOf(dir) === idx && fs.existsSync(dir));

  const targetDb = path.join(newUserData, NEW_DB_BASENAME);
  if (!fs.existsSync(targetDb)) {
    for (const dir of candidateDirs) {
      const legacyDb = path.join(dir, LEGACY_DB_BASENAME);
      const relocatedNewDb = dir !== newUserData ? path.join(dir, NEW_DB_BASENAME) : null;
      const sourceDb = fs.existsSync(legacyDb)
        ? legacyDb
        : relocatedNewDb && fs.existsSync(relocatedNewDb)
          ? relocatedNewDb
          : null;

      if (sourceDb) {
        copyIfMissing(sourceDb, targetDb, 'database');
        copyIfMissing(`${sourceDb}-wal`, `${targetDb}-wal`, 'database WAL');
        copyIfMissing(`${sourceDb}-shm`, `${targetDb}-shm`, 'database SHM');
        break;
      }
    }
  }

  const targetSecurity = path.join(newUserData, NEW_SECURITY_FILENAME);
  if (!fs.existsSync(targetSecurity)) {
    for (const dir of candidateDirs) {
      const legacySec = path.join(dir, LEGACY_SECURITY_FILENAME);
      const relocatedSec = dir !== newUserData ? path.join(dir, NEW_SECURITY_FILENAME) : null;
      const sourceSec = fs.existsSync(legacySec)
        ? legacySec
        : relocatedSec && fs.existsSync(relocatedSec)
          ? relocatedSec
          : null;

      if (sourceSec && copyIfMissing(sourceSec, targetSecurity, 'security settings')) {
        break;
      }
    }
  }

  for (const logoName of LOGO_FILENAMES) {
    const targetLogo = path.join(newUserData, logoName);
    if (fs.existsSync(targetLogo)) continue;
    for (const dir of candidateDirs) {
      if (dir === newUserData) continue;
      if (copyIfMissing(path.join(dir, logoName), targetLogo, 'company logo')) {
        break;
      }
    }
  }
}
