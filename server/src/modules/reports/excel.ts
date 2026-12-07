import ExcelJS from 'exceljs';
import { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';

export interface Column {
  header: string;
  key: string;
  width?: number;
}

export interface Sheet {
  name: string;
  title?: string;
  subtitle?: string;
  columns: Column[];
  rows: Record<string, unknown>[];
}

/** ينشئ ملف Excel باتجاه من اليمين إلى اليسار ويرسله للمستخدم */
export async function sendExcel(res: Response, filename: string, sheets: Sheet[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'منصة مدرسة فافين';
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.name.slice(0, 31), { views: [{ rightToLeft: true, state: 'frozen', ySplit: s.title ? 3 : 1 }] });
    let startRow = 1;
    if (s.title) {
      ws.mergeCells(1, 1, 1, Math.max(1, s.columns.length));
      const t = ws.getCell(1, 1);
      t.value = s.title;
      t.font = { bold: true, size: 14 };
      t.alignment = { horizontal: 'center' };
      ws.mergeCells(2, 1, 2, Math.max(1, s.columns.length));
      ws.getCell(2, 1).value = s.subtitle ?? `تاريخ الإصدار: ${new Date().toLocaleDateString('ar-SY')}`;
      ws.getCell(2, 1).alignment = { horizontal: 'center' };
      startRow = 3;
    }
    ws.columns = s.columns.map((c) => ({ key: c.key, width: c.width ?? 16 }));
    const header = ws.getRow(startRow);
    s.columns.forEach((c, i) => {
      const cell = header.getCell(i + 1);
      cell.value = c.header;
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
    header.height = 22;
    s.rows.forEach((r) => {
      const row = ws.addRow(s.columns.map((c) => (r[c.key] ?? '') as ExcelJS.CellValue));
      row.alignment = { horizontal: 'right' };
    });
    ws.eachRow((row, n) => {
      if (n < startRow) return;
      row.eachCell((cell) => {
        cell.border = { top: { style: 'thin', color: { argb: 'FFD1D5DB' } }, bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } }, left: { style: 'thin', color: { argb: 'FFD1D5DB' } }, right: { style: 'thin', color: { argb: 'FFD1D5DB' } } };
      });
    });
  }
  const buf = await wb.xlsx.writeBuffer();
  res.set({
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}.xlsx`,
  });
  return new StreamableFile(Buffer.from(buf));
}
