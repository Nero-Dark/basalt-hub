// Dev-only check: build a tiny PDF and run the same extraction path the app uses.
// Usage: node scripts/test-pdf-extract.mjs   (or: npx electron scripts/test-pdf-extract.cjs)
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export function buildPdf(lines) {
  const content = `BT /F1 18 Tf 72 720 Td (${lines[0]}) Tj 0 -28 Td (${lines[1]}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

function itemsToText(items) {
  let text = '';
  let prevEnd = -1;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const t = it.transform;
    if (t && prevEnd >= 0 && !it.hasEOL) {
      const gap = t[4] - prevEnd;
      if (gap > 1 && !text.endsWith(' ') && !it.str.startsWith(' ')) text += ' ';
    }
    text += it.str;
    if (t) prevEnd = t[4] + (it.width ?? 0);
    if (it.hasEOL) {
      text += '\n';
      prevEnd = -1;
    }
  }
  return text;
}

export async function extract(buf) {
  const task = getDocument({ data: new Uint8Array(buf), verbosity: 0, isEvalSupported: false });
  const doc = await task.promise;
  let text = '';
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    text += itemsToText(tc.items) + '\n\n';
    page.cleanup();
  }
  await task.destroy();
  return text;
}

const buf = buildPdf(['Hello Basalt Hub', 'Line two: 12345']);
const text = await extract(buf);
console.log('EXTRACTED:', JSON.stringify(text));
if (!text.includes('Hello Basalt Hub') || !text.includes('Line two')) {
  console.error('FAIL: expected text not found');
  process.exit(1);
}
if (!text.includes('\n')) {
  console.error('FAIL: expected a line break between the two Td runs');
  process.exit(1);
}
console.log('PASS');
