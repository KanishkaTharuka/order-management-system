import crypto from 'crypto';
import { sql } from 'drizzle-orm';
import { SRI_LANKA_LOCATIONS_SEED } from '@privateprofit/shared';
import type { AppDb } from '../db/client';
import { locations } from '../db/schema';

export function seedLocationsIfEmptySqlite(db: AppDb): number {
  return db.transaction((tx) => {
    const countRow = tx
      .select({ count: sql<number>`count(*)` })
      .from(locations)
      .get();

    if ((countRow?.count ?? 0) > 0) {
      return 0;
    }

    const now = new Date().toISOString();
    const rows = SRI_LANKA_LOCATIONS_SEED.flatMap((group) =>
      group.cities.map((city) => ({
        id: crypto.randomUUID(),
        province: group.province,
        district: group.district,
        city,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })),
    );

    if (rows.length > 0) {
      tx.insert(locations).values(rows).onConflictDoNothing().run();
    }

    return rows.length;
  });
}
