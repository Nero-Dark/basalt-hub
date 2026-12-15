// Dev-only check inside Electron's Node: require() of the ESM pdfjs legacy build,
// mirroring what tsc emits in dist-electron (Promise.resolve().then(() => require(...))).
const { app } = require('electron');

function buildPdf(lines) {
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

(async () => {
  console.log('NODE=' + process.versions.node);
  const mod = require('pdfjs-dist/legacy/build/pdf.mjs');
  console.log('getDocument:', typeof mod.getDocument);
  const task = mod.getDocument({ data: new Uint8Array(buildPdf(['Electron require check', 'second line'])), verbosity: 0, isEvalSupported: false });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const tc = await page.getTextContent();
  let text = '';
  let prevEnd = -1;
  for (const it of tc.items) {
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
  await task.destroy();
  console.log('EXTRACTED:', JSON.stringify(text));
  const ok = text.includes('Electron require check') && text.includes('second line');
  console.log(ok ? 'PASS' : 'FAIL');
  app.exit(ok ? 0 : 1);
})().catch((e) => {
  console.error('ERROR:', e && e.message);
  app.exit(2);
});
