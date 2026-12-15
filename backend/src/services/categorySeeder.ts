import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { FinanceEntryType } from '@toms/shared';
import type { AppDb } from '../db/client';
import { financeCategories } from '../db/schema';
import { FinanceCategoryModel } from '../models/FinanceCategory';

interface SeedCategorySpec {
  type: FinanceEntryType;
  name: string;
  isSystem: boolean;
}

const DEFAULT_FINANCE_CATEGORIES: SeedCategorySpec[] = [
  { type: 'EXPENSE', name: 'Ads', isSystem: true },
  { type: 'EXPENSE', name: 'Product Cost', isSystem: true },
  { type: 'EXPENSE', name: 'Packaging', isSystem: true },
  { type: 'EXPENSE', name: 'Courier', isSystem: true },
  { type: 'EXPENSE', name: 'Return Courier', isSystem: true },
  { type: 'EXPENSE', name: 'Other', isSystem: true },
  { type: 'INCOME', name: 'Order Sales', isSystem: true },
  { type: 'INCOME', name: 'Other Income', isSystem: false },
];

export async function ensureDefaultFinanceCategories(): Promise<void> {
  for (const spec of DEFAULT_FINANCE_CATEGORIES) {
    const existing = await FinanceCategoryModel.findOne({
      type: spec.type,
      name: spec.name,
    }).collation({ locale: 'en', strength: 2 });

    if (!existing) {
      await FinanceCategoryModel.create({
        type: spec.type,
        name: spec.name,
        isSystem: spec.isSystem,
        isActive: true,
      });
    } else if (spec.isSystem && (!existing.isSystem || !existing.isActive)) {
      await FinanceCategoryModel.updateOne(
        { _id: existing._id },
        { $set: { isSystem: true, isActive: true } },
      );
    }
  }
}

export function seedDefaultFinanceCategoriesSqlite(db: AppDb): void {
  db.transaction((tx) => {
    const now = new Date().toISOString();
    for (const spec of DEFAULT_FINANCE_CATEGORIES) {
      // finance_categories.name has COLLATE NOCASE on the unique index, so eq() matches case-insensitively
      const existing = tx
        .select()
        .from(financeCategories)
        .where(
          and(
            eq(financeCategories.type, spec.type),
            eq(financeCategories.name, spec.name),
          ),
        )
        .get();

      if (!existing) {
        tx.insert(financeCategories)
          .values({
            id: crypto.randomUUID(),
            type: spec.type,
            name: spec.name,
            isSystem: spec.isSystem,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          })
          .run();
      } else if (spec.isSystem && (!existing.isSystem || !existing.isActive)) {
        tx.update(financeCategories)
          .set({ isSystem: true, isActive: true, updatedAt: now })
          .where(eq(financeCategories.id, existing.id))
          .run();
      }
    }
  });
}
