// patch-dom-to-pptx.mjs
// dom-to-pptx 2.1.2 のnpm配布物（dist/dom-to-pptx.bundle.js）へ、MarkdownUtil用の小さな修正を当てる。
// 開発時だけ使うスクリプトで、配布物（利用者端末）では実行しない。
//
//   node tools/patch-dom-to-pptx.mjs <npm配布物のdom-to-pptx.bundle.js> vendor/dom-to-pptx/dom-to-pptx.bundle.js
//
// 修正の内容と理由（Issue #41。詳細は docs/dependencies.md の「dom-to-pptx」）:
//  1. ブラウザ上で1行に収まっているテキストの図形に、描画差を吸収する余裕幅を足す。
//     dom-to-pptxは図形の幅を「ブラウザで計測した文字列の幅」とほぼ同じにするため、PowerPoint側で
//     わずかでも文字幅が大きいと、元は1行のテキストが折り返す。余裕幅は親要素の利用可能幅・
//     同じ行の隣接要素・配置の向き（左/中央/右揃え）の範囲内に限る。元から複数行のテキスト、
//     背景・枠線のある図形、回転した図形、折り返し無効の要素は変更しない。
//  2. 箇条書きの左内部余白から、記号用の段落インデントの分を差し引く。CSSのpadding-left（記号を置く
//     領域を含む）をそのまま内部余白にし、さらに記号の幅だけ段落インデントを取っているため、
//     本文の開始位置が記号の幅だけ右へずれ、有効な文字幅も同じだけ狭くなっていた（二重計上）。
//
// 元の配布物のSHA-256が想定と異なる場合は中止する（別バージョンへ誤って当てないため）。

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const EXPECTED_SHA256 = 'df8fca27232864a4ad01d7ad8a5be1e867ab26b9562a3e5e66c8429b644256d4';
export const PATCH_MARKER = '[MarkdownUtil patch #41]';

// String.raw: ヘルパー内の正規表現のエスケープ（\( 等）をそのまま出力するため（#41 レビュー指摘）。
const HELPERS = String.raw`
  // ${PATCH_MARKER} ここから: MarkdownUtilが追加した補助関数（tools/patch-dom-to-pptx.mjs）
  // ブラウザ上で1行に収まっているテキストの図形に、描画差を吸収する余裕幅を足す。
  function mdutilCountLines(target) {
    const range = document.createRange();
    if (target.nodeType === 3) range.selectNode(target);
    else range.selectNodeContents(target);
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0.5 && r.height > 0.5);
    range.detach();
    const lines = [];
    for (const r of rects) {
      const mid = r.top + r.height / 2;
      if (!lines.some((line) => Math.abs(line - mid) < r.height / 2)) lines.push(mid);
    }
    return lines.length;
  }

  function mdutilIsInline(el) {
    const display = window.getComputedStyle(el).display;
    return display.startsWith('inline') || display === 'contents' || display === 'ruby';
  }

  function mdutilIsDecorated(style) {
    // 計算後の透明色は rgba(0, 0, 0, 0) / transparent。アルファが0の色は背景なしとみなす。
    const hasBg = (!!style.backgroundImage && style.backgroundImage !== 'none')
      || !/^(transparent|rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0(\.0+)?\s*\))$/.test(style.backgroundColor);
    const hasBorder = ['Top', 'Right', 'Bottom', 'Left'].some((side) => (parseFloat(style['border' + side + 'Width']) || 0) > 0
      && style['border' + side + 'Style'] !== 'none');
    return hasBg || hasBorder || style.overflowX !== 'visible' || style.display === 'table-cell';
  }

  // 余裕幅を足してよい範囲（ブラウザ座標のpx）。祖先をたどり、
  //  - スライド（変換の起点のsection）に達したら、その余白を含む内側（padding box）まで
  //  - 背景・枠線・はみ出し制限のある箱（引用・表のセル・カード等）に達したら、その内容領域まで
  //  - 途中の各階層で、同じ行に並ぶブロック要素（2列・カード型の配置）の手前まで
  // に制限する。同じ行の文中の要素（太字・インラインコード等）は、元から隣り合って並ぶため制限しない。
  function mdutilGrowBounds(target, isTextNode, box) {
    let left = -Infinity;
    let right = Infinity;
    let cur = isTextNode ? target.parentElement : target;
    for (let depth = 0; cur && depth < 50; depth++) {
      const curStyle = window.getComputedStyle(cur);
      const isOutOfFlow = curStyle.position === 'absolute' || curStyle.position === 'fixed';
      const parent = isOutOfFlow ? (cur.offsetParent || cur.parentElement) : cur.parentElement;
      if (!parent || (parent.namespaceURI !== 'http://www.w3.org/1999/xhtml')) break;
      if (!isOutOfFlow) {
        for (const sib of Array.from(parent.children)) {
          if (sib === cur || mdutilIsInline(sib)) continue;
          const sibStyle = window.getComputedStyle(sib);
          if (sibStyle.position === 'absolute' || sibStyle.position === 'fixed' || sibStyle.display === 'none') continue;
          const sr = sib.getBoundingClientRect();
          if (sr.width <= 0 || sr.height <= 0) continue;
          if (!(sr.top < box.bottom - 0.5 && sr.bottom > box.top + 0.5)) continue;
          if (sr.left >= box.right - 0.5) right = Math.min(right, sr.left);
          if (sr.right <= box.left + 0.5) left = Math.max(left, sr.right);
        }
      }
      const ps = window.getComputedStyle(parent);
      const pr = parent.getBoundingClientRect();
      const bl = parseFloat(ps.borderLeftWidth) || 0;
      const br = parseFloat(ps.borderRightWidth) || 0;
      const isSlideRoot = parent.tagName.toLowerCase() === 'section'
        && parent.parentElement && parent.parentElement.namespaceURI !== 'http://www.w3.org/1999/xhtml';
      if (isSlideRoot || isOutOfFlow) {
        left = Math.max(left, pr.left + bl);
        right = Math.min(right, pr.right - br);
        break;
      }
      if (mdutilIsDecorated(ps)) {
        left = Math.max(left, pr.left + bl + (parseFloat(ps.paddingLeft) || 0));
        right = Math.min(right, pr.right - br - (parseFloat(ps.paddingRight) || 0));
        break;
      }
      cur = parent;
    }
    if (!Number.isFinite(left) || !Number.isFinite(right)) return null;
    return { left, right };
  }

  function mdutilApplySlack(options, box, bounds, fontSizePx, config) {
    if (!bounds) return;
    const slack = Math.max(fontSizePx, box.width * 0.06);
    const align = options.align || 'left';
    const roomLeft = Math.max(0, box.left - bounds.left);
    const roomRight = Math.max(0, bounds.right - box.right);
    let addLeft = 0;
    let addRight = 0;
    if (align === 'center' || align === 'ctr') {
      addLeft = addRight = Math.min(slack / 2, roomLeft, roomRight);
    } else if (align === 'right' || align === 'r') {
      addLeft = Math.min(slack, roomLeft);
    } else {
      addRight = Math.min(slack, roomRight);
    }
    if (addLeft + addRight <= 0) return;
    const k = PX_TO_INCH * config.scale;
    options.x -= addLeft * k;
    options.w += (addLeft + addRight) * k;
  }

  function mdutilBoxOf(options, config) {
    const k = PX_TO_INCH * config.scale;
    const left = (options.x - config.offX) / k + config.rootX;
    const top = (options.y - config.offY) / k + config.rootY;
    const width = options.w / k;
    const height = options.h / k;
    return { left, top, width, height, right: left + width, bottom: top + height };
  }

  function mdutilWidenSingleLineText(options, target, isTextNode, config) {
    try {
      if (!options || options.wrap === false || options.rotate || options.vert || options.fill || options.line) return options;
      if (mdutilCountLines(target) !== 1) return options;
      const el = isTextNode ? target.parentElement : target;
      const box = mdutilBoxOf(options, config);
      const fontSizePx = parseFloat(window.getComputedStyle(el).fontSize) || 16;
      mdutilApplySlack(options, box, mdutilGrowBounds(target, isTextNode, box), fontSizePx, config);
    } catch (e) {
      console.warn('dom-to-pptx (MarkdownUtil patch): text slack skipped', e);
    }
    return options;
  }

  // 疑似要素（ページ番号等）。Rangeで行数を数えられないため、高さが1行分かどうかで判定する。
  function mdutilWidenPseudoText(options, host, pseudoStyle, config) {
    try {
      if (!options || options.fill || options.line || options.rotate) return options;
      const fontSizePx = parseFloat(pseudoStyle.fontSize) || 16;
      const lineHeightPx = parseFloat(pseudoStyle.lineHeight) || fontSizePx * 1.2;
      const box = mdutilBoxOf(options, config);
      if (box.height > lineHeightPx * 1.5) return options;
      const hostStyle = window.getComputedStyle(host);
      const hr = host.getBoundingClientRect();
      const bounds = pseudoStyle.position === 'absolute' || pseudoStyle.position === 'fixed'
        ? { left: hr.left + (parseFloat(hostStyle.borderLeftWidth) || 0), right: hr.right - (parseFloat(hostStyle.borderRightWidth) || 0) }
        : { left: hr.left + (parseFloat(hostStyle.paddingLeft) || 0), right: hr.right - (parseFloat(hostStyle.paddingRight) || 0) };
      mdutilApplySlack(options, box, bounds, fontSizePx, config);
    } catch (e) {
      console.warn('dom-to-pptx (MarkdownUtil patch): pseudo text slack skipped', e);
    }
    return options;
  }

  // 箇条書き: 記号用の段落インデント分を左内部余白から差し引く（CSSでは記号もpadding-leftの中に置かれる）。
  function mdutilListMargin(listMargin, listItems, config) {
    const hasBullet = listItems.some((p) => p && p.options && p.options.bullet);
    if (!hasBullet || !Array.isArray(listMargin)) return listMargin;
    const margin = listMargin.slice();
    margin[0] = Math.max(0, (margin[0] || 0) - 20 * config.scale);
    return margin;
  }
  // ${PATCH_MARKER} ここまで
`;

const REPLACEMENTS = [
  {
    name: 'helpers',
    find: '  function prepareRenderItem(node, config, domOrder, pptx, effectiveZIndex, computedStyle, globalOptions = {}) {',
    replace: (s) => `${HELPERS}\n${s}`,
  },
  {
    name: 'text node',
    find: `            options: {
              x,
              y,
              w: unrotatedW,
              h: unrotatedH,
              margin: 0,
              autoFit: true,
              wrap: !(style.whiteSpace === 'nowrap' || style.whiteSpace === 'pre'),
            },`,
    replace: () => `            // ${PATCH_MARKER}
            options: mdutilWidenSingleLineText({
              x,
              y,
              w: unrotatedW,
              h: unrotatedH,
              margin: 0,
              autoFit: true,
              wrap: !(style.whiteSpace === 'nowrap' || style.whiteSpace === 'pre'),
            }, node, true, config),`,
  },
  {
    name: 'text container',
    find: `          textParts: textPayload.text,
          options: {
            x,
            y,
            w,
            h,
            align: textPayload.align,
            valign: textPayload.valign,
            rotate: rotation,
            margin: textPayload.margin,
            wrap: !(style.whiteSpace === 'nowrap' || style.whiteSpace === 'pre'),
            autoFit: true,
            vert: writingModeVert,
            ...(writingModeVert && { textDirection: mapVertToTextDirection(writingModeVert) }),
          },`,
    replace: () => `          textParts: textPayload.text,
          // ${PATCH_MARKER}
          options: mdutilWidenSingleLineText({
            x,
            y,
            w,
            h,
            align: textPayload.align,
            valign: textPayload.valign,
            rotate: rotation,
            margin: textPayload.margin,
            wrap: !(style.whiteSpace === 'nowrap' || style.whiteSpace === 'pre'),
            autoFit: true,
            vert: writingModeVert,
            ...(writingModeVert && { textDirection: mapVertToTextDirection(writingModeVert) }),
          }, node, false, config),`,
  },
  {
    name: 'shape text',
    find: `          items.push({
            type: 'text',
            zIndex: parentSortKey.concat([0, -1]),
            domOrder,
            textParts: textPayload.text,
            options: textOptions,
          });`,
    replace: (s) => `          // ${PATCH_MARKER} 背景・枠線・影の無い（透明な）テキスト図形だけ
          if (!textOptions.fill && !textOptions.line && !textOptions.shadow) mdutilWidenSingleLineText(textOptions, node, false, config);
${s}`,
  },
  {
    name: 'pseudo text',
    find: `      if (isCircle) {
        textOptions.rectRadius = Math.min(w, h) / 2;`,
    replace: (s) => `      mdutilWidenPseudoText(textOptions, node, pseudoStyle, config); // ${PATCH_MARKER}

${s}`,
  },
  {
    name: 'list margin',
    find: `            // CSS padding applied as PPTX text box insets, in points
            margin: listMargin,`,
    replace: () => `            // CSS padding applied as PPTX text box insets, in points
            margin: mdutilListMargin(listMargin, listItems, config), // ${PATCH_MARKER}`,
  },
];

export function patchBundle(source) {
  // npm配布物の改行はCRLF。置換文字列の改行を配布物に合わせる。
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const toEol = (text) => text.replace(/\r?\n/g, eol);
  let out = source;
  for (const r of REPLACEMENTS) {
    const find = toEol(r.find);
    const count = out.split(find).length - 1;
    if (count !== 1) throw new Error(`patch "${r.name}": 置換対象が${count}箇所あります（1箇所である必要があります）`);
    out = out.replace(find, () => toEol(r.replace(r.find)));
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , src, dest] = process.argv;
  if (!src || !dest) {
    console.error('usage: node tools/patch-dom-to-pptx.mjs <original bundle> <output bundle>');
    process.exit(2);
  }
  const source = readFileSync(src, 'utf8');
  const sha = createHash('sha256').update(source).digest('hex');
  if (sha !== EXPECTED_SHA256) {
    console.error(`元の配布物のSHA-256が想定と異なります: ${sha}`);
    process.exit(1);
  }
  writeFileSync(dest, patchBundle(source));
  console.log(`patched: ${dest}`);
}
