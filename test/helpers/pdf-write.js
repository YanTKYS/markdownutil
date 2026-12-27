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
  return serialize(objects);
}

/** 文字コードがそのままUnicodeになる対応表（日本語を埋め込みフォントなしで書くため）。 */
const TO_UNICODE = [
  '/CIDInit /ProcSet findresource begin', '12 dict begin', 'begincmap', '/CMapName /Identity-Unicode def', '/CMapType 2 def',
  '1 begincodespacerange', '<0000> <FFFF>', 'endcodespacerange', '1 beginbfrange', '<0000> <FFFF> <0000>', 'endbfrange',
  'endcmap', 'end', 'end',
].join('\n');

const utf16Hex = (text) => [...Array(text.length).keys()].map((i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('');

/**
 * 同じ形のページが続く帳票のPDFを組み立てる（#71。benriのtest/fixtures/make-form-pdf.pyと同じ構造）。
 * @param {Array<null | { lines: Array<string | [string, number]>, spacing?: number, field?: string }>} pages
 *   nullは画像だけのページ。linesは1行ずつ上から並べる（[文字列, 上からの位置]で位置も指定できる）。
 *   fieldは入力欄（フォーム）の値
 * @param {{ encoding?: string }} [options] encoding: 日本語のCMap名（例: UniJIS-UTF16-H）。指定すると、
 *   文字の対応表を持たず、読む側がCMapのデータを必要とするPDFになる
 * @returns {Uint8Array}
 */
export function buildFormPdf(pages, { encoding } = {}) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R /AcroForm 3 0 R >>', '', ''];
  const add = (body) => objects.push(body);
  const stream = (content, extra = '') => `<< /Length ${content.length} ${extra}>>\nstream\n${content}\nendstream`;

  const toUnicode = add(stream(TO_UNICODE));
  const descriptor = add('<< /Type /FontDescriptor /FontName /HeiseiKakuGo-W5 /Flags 4 /FontBBox [-92 -250 1010 922] /ItalicAngle 0 /Ascent 752 /Descent -221 /CapHeight 737 /StemV 114 >>');
  const descendant = add('<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiKakuGo-W5 '
    + `/CIDSystemInfo << /Registry (Adobe) /Ordering (${encoding ? 'Japan1' : 'Identity'}) /Supplement ${encoding ? 5 : 0} >> `
    + `/FontDescriptor ${descriptor} 0 R /DW 1000 ${encoding ? '' : '/W [32 126 500] '}>>`);
  const font = add(`<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiKakuGo-W5 /Encoding /${encoding ?? 'Identity-H'} `
    + `/DescendantFonts [${descendant} 0 R] ${encoding ? '' : `/ToUnicode ${toUnicode} 0 R `}>>`);
  const helvetica = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const image = add(stream('\x80', '/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 '));

  const kids = [];
  const fields = [];
  pages.forEach((page, index) => {
    const content = page
      ? page.lines.map((line, i) => (Array.isArray(line) ? line : [line, 70 + i * (page.spacing ?? 26)]))
        .map(([text, top]) => `BT /F1 12 Tf 60 ${842 - top} Td <${utf16Hex(text)}> Tj ET`).join('\n')
      : 'q 595 0 0 842 0 0 cm /Im1 Do Q';
    const contentId = add(stream(content));
    let annots = '';
    if (page?.field) {
      const appearance = add(stream(`BT /Helv 12 Tf 2 5 Td (${page.field}) Tj ET`,
        `/Type /XObject /Subtype /Form /BBox [0 0 150 20] /Resources << /Font << /Helv ${helvetica} 0 R >> >> `));
      fields.push(add(`<< /Type /Annot /Subtype /Widget /FT /Tx /T (amount${index + 1}) /V <FEFF${utf16Hex(page.field)}> `
        + `/DA (/Helv 12 Tf 0 g) /Rect [200 600 350 620] /F 4 /AP << /N ${appearance} 0 R >> >>`));
      annots = ` /Annots [${fields.at(-1)} 0 R]`;
    }
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentId} 0 R `
      + `/Resources << ${page ? `/Font << /F1 ${font} 0 R >>` : `/XObject << /Im1 ${image} 0 R >>`} >>${annots} >>`));
  });
  const refs = (ids) => ids.map((id) => `${id} 0 R`).join(' ');
  objects[1] = `<< /Type /Pages /Kids [${refs(kids)}] /Count ${kids.length} >>`;
  objects[2] = `<< /Fields [${refs(fields)}] /DR << /Font << /Helv ${helvetica} 0 R >> >> /DA (/Helv 12 Tf 0 g) >>`;
  return serialize(objects);
}

/** オブジェクトの一覧（1番目がカタログ）を、相互参照表付きのPDFにする。 */
function serialize(objects) {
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
