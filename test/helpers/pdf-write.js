// pdf-write.js
// テスト用に、テキストだけのページと画像だけ（スキャン相当）のページを持つ最小のPDFを組み立てる。
// テスト用バイナリをリポジトリへ置かずに済ませるためのヘルパー。

/**
 * @param {Array<'text'|'image'|'text+image'>} pages ページごとの種類
 *   - 'text': 本文の行だけのページ（1行目は「Hello text page …」、以降はページ番号入りの本文）
 *   - 'image': 文字を持たない画像だけのページ（スキャン相当）
 *   - 'text+image': 本文の行と小さな画像（ロゴ等）があるページ（文字として読めるページ）
 * @returns {Uint8Array}
 */
const WORDS = [
  'application', 'residence', 'certificate', 'permit', 'subsidy', 'payment', 'inspection', 'registration',
  'welfare', 'housing', 'tax', 'school', 'waste', 'road', 'library', 'park', 'water', 'clinic', 'archive',
  'budget', 'contract', 'election', 'festival', 'harbor', 'museum',
];

export function buildPdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body);
  const nextId = () => objects.length + 1;

  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(''); // 2: Pages（最後に埋める）
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'); // 3: フォント

  const kids = [];
  pages.forEach((kind, index) => {
    let content;
    let resources;
    if (kind === 'text' || kind === 'text+image') {
      // ページごとに異なる本文にする。行頭を「Page N」にしない（抽出エンジンがページ番号の行と
      // みなして取り除くため）。各行には「Item ページ-行」の目印を入れ、テストで出力の順序を確かめる。
      // 1ページ目だけ、既存のテストが確かめる「Hello text page …」の行から始める。
      const lines = index === 0 ? ['Hello text page with enough words to count as text'] : [];
      for (let i = 1; i <= 12; i++) {
        const a = WORDS[(index * 7 + i * 3) % WORDS.length];
        const b = WORDS[(index * 5 + i * 11 + 4) % WORDS.length];
        const c = WORDS[(index * 13 + i * 2 + 9) % WORDS.length];
        lines.push(`Item ${index + 1}-${i}: the ${a} ${b} is reviewed by the ${c} section in charge.`);
      }
      content = `BT /F1 12 Tf 14 TL 72 720 Td ${lines.map((line) => `(${line}) Tj T*`).join(' ')} ET`;
      resources = '<< /Font << /F1 3 0 R >> >>';
      if (kind === 'text+image') {
        const imageId = nextId();
        add('<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >>\nstream\n\x80\nendstream');
        content += ' q 120 0 0 60 420 60 cm /Im1 Do Q';
        resources = `<< /Font << /F1 3 0 R >> /XObject << /Im1 ${imageId} 0 R >> >>`;
      }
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
  });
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
