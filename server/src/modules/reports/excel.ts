import ExcelJS from 'exceljs';
import { StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { excelEn } from './excel-en';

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

/** ينشئ ملف Excel بلغة المستخدم (من اليمين إلى اليسار بالعربية) ويرسله له. عناوين الواجبات كتبها الأساتذة فتبقى كما هي */
export async function sendExcel(res: Response, filename: string, sheets: Sheet[]) {
  const en = res.req.cookies?.harf_lang === 'en';
  const L = <V>(v: V): V => (en && typeof v === 'string' ? (excelEn(v) as V) : v);
  const wb = new ExcelJS.Workbook();
  wb.creator = en ? 'HARF Educational Platform' : 'منصة حرف التعليمية';
  wb.created = new Date();
  for (const s of sheets) {
    const ws = wb.addWorksheet(L(s.name).slice(0, 31), { views: [{ rightToLeft: !en, state: 'frozen', ySplit: s.title ? 3 : 1 }] });
    let startRow = 1;
    if (s.title) {
      ws.mergeCells(1, 1, 1, Math.max(1, s.columns.length));
      const t = ws.getCell(1, 1);
      t.value = L(s.title);
      t.font = { bold: true, size: 14 };
      t.alignment = { horizontal: 'center' };
      ws.mergeCells(2, 1, 2, Math.max(1, s.columns.length));
      ws.getCell(2, 1).value = s.subtitle ? L(s.subtitle) : en ? `Issued: ${new Date().toLocaleDateString('en-GB')}` : `تاريخ الإصدار: ${new Date().toLocaleDateString('ar-SY')}`;
      ws.getCell(2, 1).alignment = { horizontal: 'center' };
      startRow = 3;
    }
    ws.columns = s.columns.map((c) => ({ key: c.key, width: c.width ?? 16 }));
    const header = ws.getRow(startRow);
    s.columns.forEach((c, i) => {
      const cell = header.getCell(i + 1);
      cell.value = L(c.header);
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
    header.height = 22;
    s.rows.forEach((r) => {
      const row = ws.addRow(s.columns.map((c) => ((c.key === 'title' ? r[c.key] : L(r[c.key])) ?? '') as ExcelJS.CellValue));
      row.alignment = { horizontal: en ? 'left' : 'right' };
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
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(L(filename))}.xlsx`,
  });
  return new StreamableFile(Buffer.from(buf));
}
