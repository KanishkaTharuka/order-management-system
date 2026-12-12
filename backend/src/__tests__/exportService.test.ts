import ExcelJS from 'exceljs';
import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OrderRecord } from '@toms/shared';
import { ExportBatchModel } from '../models/ExportBatch';
import { OrderModel } from '../models/Order';
import {
  buildConfirmedOrdersWorkbook,
  confirmExportBatchProcessed,
  generateConfirmedExport,
} from '../services/exportService';

const sampleConfirmedOrder: OrderRecord = {
  id: new Types.ObjectId().toString(),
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

describe('ExcelJS Export & Batch Tracking (Phase 7)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('generates valid Standard TOMS .xlsx workbook preserving phone strings', async () => {
    const buffer = await buildConfirmedOrdersWorkbook(
      [sampleConfirmedOrder],
      'STANDARD_TOMS',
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

  it('queries strictly CONFIRMED orders and creates GENERATED batch without auto-marking exported', async () => {
    const doc = new OrderModel({
      ...sampleConfirmedOrder,
      _id: new Types.ObjectId(sampleConfirmedOrder.id),
      dedupeKey: 'dk1',
      importedDate: new Date(sampleConfirmedOrder.importedDate),
      updatedDate: new Date(sampleConfirmedOrder.updatedDate),
    });

    const findSpy = vi.spyOn(OrderModel, 'find').mockReturnValue({
      sort: vi.fn().mockResolvedValue([doc]),
    } as never);

    const batchId = new Types.ObjectId();
    vi.spyOn(ExportBatchModel, 'create').mockResolvedValue({
      _id: batchId,
      exportedAt: new Date('2026-12-12T12:00:00.000Z'),
      fileName: 'TOMS_Confirmed_Orders_2026-12-12.xlsx',
      orderIds: [doc._id],
      orderCount: 1,
      processingStatus: 'GENERATED',
      confirmedAt: null,
    } as never);

    const updateSpy = vi.spyOn(OrderModel, 'updateMany');

    const res = await generateConfirmedExport({ format: 'STANDARD_TOMS' });

    expect(findSpy).toHaveBeenCalledWith({ status: 'CONFIRMED', exportedAt: null });
    expect(res.batch.processingStatus).toBe('GENERATED');
    expect(res.exportedOrderCount).toBe(1);
    expect(res.fileBase64).toBeDefined();
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('marks orders exportedAt only when export batch is explicitly confirmed', async () => {
    const batchId = new Types.ObjectId();
    const orderId = new Types.ObjectId();
    const saveMock = vi.fn().mockResolvedValue(undefined);

    vi.spyOn(ExportBatchModel, 'findById').mockResolvedValue({
      _id: batchId,
      exportedAt: new Date('2026-12-12T12:00:00.000Z'),
      fileName: 'TOMS_Confirmed_Orders_2026-12-12.xlsx',
      orderIds: [orderId],
      orderCount: 1,
      processingStatus: 'GENERATED',
      confirmedAt: null,
      save: saveMock,
    } as never);

    const updateManySpy = vi
      .spyOn(OrderModel, 'updateMany')
      .mockResolvedValue({ modifiedCount: 1 } as never);

    const confirmed = await confirmExportBatchProcessed(batchId.toString());

    expect(confirmed.processingStatus).toBe('CONFIRMED_PROCESSED');
    expect(saveMock).toHaveBeenCalledTimes(1);
    expect(updateManySpy).toHaveBeenCalledWith(
      { _id: { $in: [orderId] }, status: 'CONFIRMED' },
      expect.objectContaining({
        $set: expect.objectContaining({ lastExportBatchId: batchId }),
      }),
    );
  });
});
