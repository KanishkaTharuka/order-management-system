import crypto from 'crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import { LocationEntry } from '@privateprofit/shared';
import { getDb } from '../client';
import { locations } from '../schema';
import { seedLocationsIfEmptySqlite } from '../../services/locationSeeder';

type LocationRow = typeof locations.$inferSelect;

export function serializeLocationRow(row: LocationRow): LocationEntry {
  return {
    id: row.id,
    province: row.province,
    district: row.district,
    city: row.city,
    isActive: row.isActive,
  };
}

export function listLocationsSqlite(): LocationEntry[] {
  const db = getDb();
  seedLocationsIfEmptySqlite(db);
  const rows = db
    .select()
    .from(locations)
    .orderBy(asc(locations.province), asc(locations.district), asc(locations.city))
    .all();
  return rows.map(serializeLocationRow);
}

export function findLocationByDistrictCitySqlite(
  district: string,
  city: string,
): LocationRow | undefined {
  const db = getDb();
  return db
    .select()
    .from(locations)
    .where(
      and(
        sql`${locations.district} = ${district} COLLATE NOCASE`,
        sql`${locations.city} = ${city} COLLATE NOCASE`,
      ),
    )
    .get();
}

export function createLocationSqlite(input: {
  province: string;
  district: string;
  city: string;
}): LocationEntry {
  const db = getDb();
  const now = new Date().toISOString();
  const row: typeof locations.$inferInsert = {
    id: crypto.randomUUID(),
    province: input.province.trim(),
    district: input.district.trim(),
    city: input.city.trim(),
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  db.insert(locations).values(row).run();
  return serializeLocationRow({
    ...row,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
}

export function updateLocationActiveSqlite(
  id: string,
  isActive: boolean,
): LocationEntry | null {
  const db = getDb();
  const now = new Date().toISOString();
  const updated = db
    .update(locations)
    .set({ isActive, updatedAt: now })
    .where(eq(locations.id, id))
    .returning()
    .get();
  return updated ? serializeLocationRow(updated) : null;
}
