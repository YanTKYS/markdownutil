// pdf-write.js
// テスト用に、テキストだけのページと画像だけ（スキャン相当）のページを持つ最小のPDFを組み立てる。
// テスト用バイナリをリポジトリへ置かずに済ませるためのヘルパー。

/**
 * @param {Array<'text'|'image'>} pages ページごとの種類（'image'は文字を持たない1x1画像のみ）
 * @returns {Uint8Array}
 */
export function buildPdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body);
  const nextId = () => objects.length + 1;

  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(''); // 2: Pages（最後に埋める）
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'); // 3: フォント

  const kids = [];
  for (const kind of pages) {
    let content;
    let resources;
    if (kind === 'text') {
      content = 'BT /F1 24 Tf 72 700 Td (Hello text page with enough words to count as text) Tj ET';
      resources = '<< /Font << /F1 3 0 R >> >>';
    } else {
      const imageId = nextId();
      add('<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n\x80\nendstream');
      content = 'q 500 0 0 700 50 50 cm /Im1 Do Q';
      resources = `<< /XObject << /Im1 ${imageId} 0 R >> >>`;
    }
    const contentId = nextId();
    add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(nextId());
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources ${resources} >>`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] /Count ${kids.length} >>`;

  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}
