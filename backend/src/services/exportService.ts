import fs from 'fs';
import path from 'path';
import ExcelJS from 'exceljs';
import { FilterQuery, Types } from 'mongoose';
import {
  ExportFormatType,
  ExportGenerateRequest,
  ExportGenerateResponse,
  OrderRecord,
} from '@toms/shared';
import { AppError } from '../middleware/errorHandler';
import { ExportBatchModel } from '../models/ExportBatch';
import { OrderDocument, OrderModel, serializeOrder } from '../models/Order';

interface ColumnSpec {
  header: string;
  key: string;
  width: number;
  isText?: boolean;
  isCurrency?: boolean;
}

const STANDARD_COLUMNS: ColumnSpec[] = [
  { header: 'Order ID', key: 'orderId', width: 22, isText: true },
  { header: 'Customer Name', key: 'customerName', width: 24 },
  { header: 'Phone Number', key: 'phoneNumber', width: 18, isText: true },
  { header: 'Secondary Phone', key: 'secondaryPhoneNumber', width: 18, isText: true },
  { header: 'Address', key: 'address', width: 38 },
  { header: 'District', key: 'district', width: 16 },
  { header: 'City', key: 'city', width: 18 },
  { header: 'Product', key: 'product', width: 26 },
  { header: 'Quantity', key: 'quantity', width: 11 },
  { header: 'Order Amount', key: 'orderAmount', width: 15, isCurrency: true },
  { header: 'Priority', key: 'priority', width: 12 },
  { header: 'Notes', key: 'notes', width: 32 },
  { header: 'Export Date', key: 'exportDate', width: 20 },
];

const COURIER_UPLOAD_COLUMNS: ColumnSpec[] = [
  { header: 'Waybill Number', key: 'waybillNumber', width: 18, isText: true },
  { header: 'Order Number', key: 'orderNumber', width: 22, isText: true },
  { header: 'Customer Name', key: 'customerName', width: 24 },
  { header: 'Address', key: 'address', width: 38 },
  { header: 'Order Description', key: 'orderDescription', width: 28 },
  { header: 'Customer First Phone No', key: 'firstPhone', width: 20, isText: true },
  { header: 'Customer Second Phone No', key: 'secondPhone', width: 20, isText: true },
  { header: 'COD Amount', key: 'codAmount', width: 15, isCurrency: true },
  { header: 'City', key: 'city', width: 18 },
  { header: 'Remarks', key: 'remarks', width: 30 },
];

export async function buildConfirmedOrdersWorkbook(
  orders: OrderRecord[],
  format: ExportFormatType,
  exportDateIso: string,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'TOMS Desktop';
  workbook.created = new Date(exportDateIso);

  const sheetName = format === 'COURIER_UPLOAD' ? 'excel_upload' : 'Confirmed Orders';
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const columns = format === 'COURIER_UPLOAD' ? COURIER_UPLOAD_COLUMNS : STANDARD_COLUMNS;
  sheet.columns = columns.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width,
  }));

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF1E3A8A' },
  };
  headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.height = 24;

  const formattedDate = exportDateIso.slice(0, 10);

  for (const order of orders) {
    const rowData =
      format === 'COURIER_UPLOAD'
        ? {
            waybillNumber: '',
            orderNumber: order.orderId,
            customerName: order.customerName,
            address: order.address,
            orderDescription: `${order.product} (x${order.quantity})`,
            firstPhone: order.phoneNumber,
            secondPhone: order.secondaryPhoneNumber ?? '',
            codAmount: order.orderAmount,
            city: order.city === 'Unassigned' ? order.district : order.city,
            remarks: order.notes,
          }
        : {
            orderId: order.orderId,
            customerName: order.customerName,
            phoneNumber: order.phoneNumber,
            secondaryPhoneNumber: order.secondaryPhoneNumber ?? '',
            address: order.address,
            district: order.district,
            city: order.city,
            product: order.product,
            quantity: order.quantity,
            orderAmount: order.orderAmount,
            priority: order.priority,
            notes: order.notes,
            exportDate: formattedDate,
          };

    const addedRow = sheet.addRow(rowData);
    columns.forEach((col, idx) => {
      const cell = addedRow.getCell(idx + 1);
      if (col.isText) {
        cell.numFmt = '@';
      } else if (col.isCurrency) {
        cell.numFmt = '#,##0.00';
      }
    });
  }

  // Auto-fit column widths conservatively within readable bounds
  columns.forEach((col, idx) => {
    const column = sheet.getColumn(idx + 1);
    let maxLen = col.header.length;
    column.eachCell({ includeEmpty: false }, (cell) => {
      const text = String(cell.value ?? '');
      if (text.length > maxLen) maxLen = text.length;
    });
    column.width = Math.min(52, Math.max(col.width, maxLen + 4));
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function generateConfirmedExport(
  req: ExportGenerateRequest,
): Promise<ExportGenerateResponse> {
  // Strict rule: ONLY CONFIRMED orders may ever be exported
  const query: FilterQuery<OrderDocument> = { status: 'CONFIRMED' };

  if (req.orderIds && req.orderIds.length > 0) {
    const validIds = req.orderIds.filter((id) => Types.ObjectId.isValid(id));
    if (validIds.length === 0) {
      throw new AppError('No valid order IDs selected for export.', 400, 'VALIDATION_ERROR');
    }
    query._id = { $in: validIds };
  }

  if (!req.includePreviouslyExported) {
    query.exportedAt = null;
  }

  const docs = await OrderModel.find(query).sort({ importedDate: -1 });
  if (docs.length === 0) {
    throw new AppError(
      'No eligible confirmed orders found for export.',
      400,
      'NO_ELIGIBLE_ORDERS',
    );
  }

  const orders = docs.map(serializeOrder);
  const exportedAt = new Date();
  const defaultFileName =
    req.format === 'COURIER_UPLOAD'
      ? `TOMS_Courier_Upload_${exportedAt.toISOString().slice(0, 10)}.xlsx`
      : `TOMS_Confirmed_Orders_${exportedAt.toISOString().slice(0, 10)}.xlsx`;

  const fileName = req.targetPath ? path.basename(req.targetPath) : defaultFileName;
  const buffer = await buildConfirmedOrdersWorkbook(
    orders,
    req.format,
    exportedAt.toISOString(),
  );

  if (req.targetPath) {
    fs.mkdirSync(path.dirname(req.targetPath), { recursive: true });
    fs.writeFileSync(req.targetPath, buffer);
  }

  // Record batch as GENERATED without marking orders exported until user confirms processing
  const batch = await ExportBatchModel.create({
    exportedAt,
    fileName,
    orderIds: docs.map((d) => d._id),
    orderCount: docs.length,
    processingStatus: 'GENERATED',
    confirmedAt: null,
  });

  return {
    batch: {
      id: batch._id.toString(),
      exportedAt: batch.exportedAt.toISOString(),
      fileName: batch.fileName,
      orderCount: batch.orderCount,
      processingStatus: batch.processingStatus,
      confirmedAt: null,
    },
    fileName,
    savedPath: req.targetPath,
    fileBase64: req.targetPath ? undefined : buffer.toString('base64'),
    exportedOrderCount: docs.length,
  };
}

export async function confirmExportBatchProcessed(batchId: string) {
  if (!Types.ObjectId.isValid(batchId)) {
    throw new AppError('Invalid export batch ID.', 400, 'INVALID_ID');
  }

  const batch = await ExportBatchModel.findById(batchId);
  if (!batch) {
    throw new AppError('Export batch not found.', 404, 'BATCH_NOT_FOUND');
  }

  if (batch.processingStatus === 'CONFIRMED_PROCESSED') {
    return {
      id: batch._id.toString(),
      exportedAt: batch.exportedAt.toISOString(),
      fileName: batch.fileName,
      orderCount: batch.orderCount,
      processingStatus: batch.processingStatus,
      confirmedAt: batch.confirmedAt ? batch.confirmedAt.toISOString() : null,
    };
  }

  const confirmedAt = new Date();
  batch.processingStatus = 'CONFIRMED_PROCESSED';
  batch.confirmedAt = confirmedAt;
  await batch.save();

  await OrderModel.updateMany(
    { _id: { $in: batch.orderIds }, status: 'CONFIRMED' },
    {
      $set: {
        exportedAt: confirmedAt,
        lastExportBatchId: batch._id,
      },
      $inc: { version: 1 },
    },
  );

  return {
    id: batch._id.toString(),
    exportedAt: batch.exportedAt.toISOString(),
    fileName: batch.fileName,
    orderCount: batch.orderCount,
    processingStatus: batch.processingStatus,
    confirmedAt: confirmedAt.toISOString(),
  };
}
