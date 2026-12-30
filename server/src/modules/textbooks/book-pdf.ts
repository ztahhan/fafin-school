/** ملف الكتاب المخفف: PDF عادي كل صفحة فيه صورة JPEG واحدة، وفي أوله سطر يعرّف الكتاب. به يُرفع الكتاب وبه يُنزَّل */
export interface BookMeta { code: string; grade: number; subject: string; title: string; part: string; order: number }
export interface BookPage { width: number; height: number; data: Uint8Array }

const MARK = '%HARF ';

export function buildBook(meta: BookMeta, pages: BookPage[]): Buffer {
  const parts: Buffer[] = [], at: number[] = [];
  let pos = 0;
  const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? Buffer.from(x) : Buffer.from(x.buffer, x.byteOffset, x.byteLength); parts.push(b); pos += b.length; };
  const obj = (n: number, ...body: (string | Uint8Array)[]) => { at[n] = pos; put(`${n} 0 obj\n`); body.forEach(put); put('\nendobj\n'); };
  put(`%PDF-1.4\n${MARK}${JSON.stringify(meta)}\n`);
  obj(1, '<</Type/Catalog/Pages 2 0 R>>');
  obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
  pages.forEach((p, i) => {
    const n = 3 + i * 3, h = Math.round((595 * p.height) / p.width), draw = `q 595 0 0 ${h} 0 0 cm /P Do Q`;
    obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 ${h}]/Contents ${n + 1} 0 R/Resources<</XObject<</P ${n + 2} 0 R>>>>>>`);
    obj(n + 1, `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`);
    obj(n + 2, `<</Type/XObject/Subtype/Image/Width ${p.width}/Height ${p.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.data.length}>>\nstream\n`, p.data, '\nendstream');
  });
  const x = pos;
  put(`xref\n0 ${at.length}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${at.length}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF\n`);
  return Buffer.concat(parts);
}

/** يقرأ ما كتبته buildBook فقط، ويعيد null لأي ملف آخر */
export function parseBook(buf: Buffer): { meta: BookMeta; pages: BookPage[] } | null {
  const start = buf.indexOf(MARK), end = buf.indexOf(10, start);
  if (buf.subarray(0, 5).toString() !== '%PDF-' || start !== 9 || end < 0) return null;
  let meta: BookMeta;
  try { meta = JSON.parse(buf.subarray(start + MARK.length, end).toString()); } catch { return null; }
  const pages: BookPage[] = [];
  for (let p = end; (p = buf.indexOf('/Subtype/Image', p)) >= 0;) {
    const m = /^\/Subtype\/Image\/Width (\d+)\/Height (\d+)\/ColorSpace\/DeviceRGB\/BitsPerComponent 8\/Filter\/DCTDecode\/Length (\d+)>>\nstream\n/.exec(buf.toString('latin1', p, p + 200));
    if (!m) return null;
    const from = p + m[0].length, data = buf.subarray(from, from + Number(m[3]));
    if (data.length !== Number(m[3]) || data[0] !== 0xff || data[1] !== 0xd8) return null;
    pages.push({ width: Number(m[1]), height: Number(m[2]), data });
    p = from + data.length;
  }
  return pages.length ? { meta, pages } : null;
}
