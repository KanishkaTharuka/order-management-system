import { SRI_LANKA_LOCATIONS_SEED } from '@toms/shared';
import { LocationModel } from '../models/Location';

export async function seedLocationsIfEmpty(): Promise<number> {
  const existingCount = await LocationModel.estimatedDocumentCount();
  if (existingCount > 0) {
    return 0;
  }

  const docs = SRI_LANKA_LOCATIONS_SEED.flatMap((group) =>
    group.cities.map((city) => ({
      province: group.province,
      district: group.district,
      city,
      isActive: true,
    })),
  );

  await LocationModel.insertMany(docs, { ordered: false });
  console.log(`[TOMS DB] Seeded ${docs.length} Sri Lanka locations into MongoDB.`);
  return docs.length;
}
