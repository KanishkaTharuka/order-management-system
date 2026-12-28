import crypto from 'crypto';
import ExcelJS from 'exceljs';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OrderRecord } from '@privateprofit/shared';
import { closeSqliteDatabase, getDb, initSqliteDatabase } from '../db/client';
import { orders } from '../db/schema';
import {
  buildConfirmedOrdersWorkbook,
  confirmExportBatchProcessed,
  generateConfirmedExport,
} from '../services/exportService';

const sampleConfirmedOrder: OrderRecord = {
  id: crypto.randomUUID(),
  orderId: '7717163008702660871',
  customerName: 'Anoma Daranagama',
  phoneNumber: '0714328727',
  secondaryPhoneNumber: '0718787192',
  address: '197/C, Batahena road, Suriyapaluwa, Kadawatha',
  province: 'Western Province',
  district: 'Gampaha',
  city: 'Kadawatha',
  product: 'Glow Serum 30ml',
  quantity: 2,
  orderAmount: 4800,
  status: 'CONFIRMED',
  priority: 'HIGH',
  callOutcome: 'ANSWERED',
  notes: 'Call before delivery',
  importedDate: '2026-12-11T08:30:00.000Z',
  updatedDate: '2026-12-11T10:00:00.000Z',
  exportedAt: null,
  version: 2,
};

describe('ExcelJS Export & Batch Tracking (SQLite)', () => {
  beforeEach(() => {
    initSqliteDatabase(':memory:');
  });

  afterEach(() => {
    closeSqliteDatabase();
  });

  it('generates valid Standard PrivateProfit .xlsx workbook preserving phone strings', async () => {
    const buffer = await buildConfirmedOrdersWorkbook(
      [sampleConfirmedOrder],
      'STANDARD_PRIVATEPROFIT',
      '2026-12-12T12:00:00.000Z',
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet('Confirmed Orders');
    expect(sheet).toBeDefined();

    const headers = (sheet?.getRow(1).values as unknown[]).slice(1);
    expect(headers).toContain('Order ID');
    expect(headers).toContain('Phone Number');
    expect(headers).toContain('Export Date');

    const row2 = sheet?.getRow(2);
    expect(row2?.getCell(1).value).toBe('7717163008702660871');
    expect(row2?.getCell(3).value).toBe('0714328727');
  });

  it('generates Courier Upload .xlsx matching excel_upload sample headers', async () => {
    const buffer = await buildConfirmedOrdersWorkbook(
      [sampleConfirmedOrder],
      'COURIER_UPLOAD',
      '2026-12-12T12:00:00.000Z',
    );

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet('excel_upload');
    expect(sheet).toBeDefined();

    const headers = (sheet?.getRow(1).values as unknown[]).slice(1);
    expect(headers).toEqual([
      'Waybill Number',
      'Order Number',
      'Customer Name',
      'Address',
      'Order Description',
      'Customer First Phone No',
      'Customer Second Phone No',
      'COD Amount',
      'City',
      'Remarks',
    ]);
  });

  it('queries strictly CONFIRMED orders, creates GENERATED batch without marking exported, and marks exportedAt on confirm', async () => {
    const db = getDb();
    db.insert(orders)
      .values({
        id: sampleConfirmedOrder.id,
        orderId: sampleConfirmedOrder.orderId,
        dedupeKey: 'dk1',
        customerName: sampleConfirmedOrder.customerName,
        phoneNumber: sampleConfirmedOrder.phoneNumber,
        secondaryPhoneNumber: sampleConfirmedOrder.secondaryPhoneNumber ?? '',
        address: sampleConfirmedOrder.address,
        province: sampleConfirmedOrder.province,
        district: sampleConfirmedOrder.district,
        city: sampleConfirmedOrder.city,
        product: sampleConfirmedOrder.product,
        quantity: sampleConfirmedOrder.quantity,
        orderAmountCents: Math.round(sampleConfirmedOrder.orderAmount * 100),
        status: 'CONFIRMED',
        priority: sampleConfirmedOrder.priority,
        callOutcome: sampleConfirmedOrder.callOutcome,
        notes: sampleConfirmedOrder.notes,
        importedDate: sampleConfirmedOrder.importedDate,
        updatedDate: sampleConfirmedOrder.updatedDate,
        exportedAt: null,
        version: 2,
      })
      .run();

    // Non-confirmed order must be excluded
    db.insert(orders)
      .values({
        id: crypto.randomUUID(),
        orderId: 'PENDING-1',
        dedupeKey: 'dk2',
        customerName: 'Pending User',
        phoneNumber: '0771111111',
        address: '1 Road',
        province: 'Western Province',
        district: 'Colombo',
        city: 'Colombo',
        product: 'Serum',
        quantity: 1,
        orderAmountCents: 100000,
        status: 'PENDING',
      })
      .run();

    const res = await generateConfirmedExport({ format: 'STANDARD_PRIVATEPROFIT' });
    expect(res.batch.processingStatus).toBe('GENERATED');
    expect(res.exportedOrderCount).toBe(1);
    expect(res.fileBase64).toBeDefined();

    const beforeConfirm = db
      .select()
      .from(orders)
      .where(eq(orders.id, sampleConfirmedOrder.id))
      .get();
    expect(beforeConfirm?.exportedAt).toBeNull();

    const confirmed = await confirmExportBatchProcessed(res.batch.id);
    expect(confirmed.processingStatus).toBe('CONFIRMED_PROCESSED');
    expect(confirmed.confirmedAt).not.toBeNull();

    const afterConfirm = db
      .select()
      .from(orders)
      .where(eq(orders.id, sampleConfirmedOrder.id))
      .get();
    expect(afterConfirm?.exportedAt).not.toBeNull();
    expect(afterConfirm?.lastExportBatchId).toBe(res.batch.id);
    expect(afterConfirm?.version).toBe(3);

    // Calling confirm twice is idempotent
    const confirmedAgain = await confirmExportBatchProcessed(res.batch.id);
    expect(confirmedAgain.processingStatus).toBe('CONFIRMED_PROCESSED');
  });
});
