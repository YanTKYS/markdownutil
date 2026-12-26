// slide-background.test.js
// slide-background.js（背景画像のMarkdownへの読み書き）を検証する。
// DOMを使わない純粋な関数なので、架空の小さなMarkdownとdata URIだけで確認できる。

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  analyze,
  canTargetSlides,
  checkBackground,
  clearBackground,
  countSlides,
  readBackground,
  setBackground,
  setBackgroundSize,
  toImageDataUri,
  usesHeadingDivider,
} from '../js/slide-background.js';

const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const A = 'data:image/png;base64,AAAA';
const B = 'data:image/jpeg;base64,BBBB';
const C = 'data:image/png;base64,CCCC';

const DECK = [
  '---',
  'marp: true',
  'theme: gaia',
  'paginate: true',
  'header: "部署名"',
  'style: |',
  '  section { font-size: 28px; }',
  '---',
  '',
  '# 1枚目',
  '',
  '<!--',
  'スピーカーノート',
  '-->',
  '',
  '---',
  '',
  '<!-- _class: lead -->',
  '',
  '## 2枚目',
  '',
  '```',
  '---',
  '```',
  '',
  '---',
  '',
  '## 3枚目',
  '',
].join('\n');

/* ---- 画像ファイル ---- */

test('toImageDataUri: 先頭のバイト列でPNG/JPEGを判定する（拡張子・MIMEは見ない）', () => {
  assert.equal(toImageDataUri(PNG_BYTES).type, 'image/png');
  assert.match(toImageDataUri(PNG_BYTES).uri, /^data:image\/png;base64,iVBORw0KGgo/);
  assert.equal(toImageDataUri(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])).type, 'image/jpeg');
  assert.equal(toImageDataUri(new TextEncoder().encode('GIF89a......')), null);
  assert.equal(toImageDataUri(new TextEncoder().encode('これは画像ではない')), null);
});

/* ---- スライド区切りの解析 ---- */

test('analyze: スライド区切りは最上位の水平線だけ（コードブロック内の---は区切りにしない）', () => {
  assert.equal(countSlides(DECK), 3);
  assert.equal(countSlides(''), 1);
  assert.equal(countSlides('# だけ'), 1);
  assert.equal(countSlides('---\nmarp: true\n---\n\n# A\n\n---\n\n# B\n'), 2);
});

test('analyze: HTMLコメント内の---や、リスト内の水平線は区切りにしない', () => {
  assert.equal(countSlides('# A\n\n<!--\n---\n-->\n\n- 項目\n\n---\n\n# B\n'), 2);
});

/* ---- 全スライド（front matter） ---- */

test('setBackground(全体): front matterへ1回だけ書き、既存のfront matterを保持する', () => {
  const out = setBackground(DECK, 'all', A, 'cover');

  assert.match(out, /^---\nmarp: true\ntheme: gaia\npaginate: true\nheader: "部署名"\nstyle: \|\n {2}section \{ font-size: 28px; \}\nbackgroundImage: 'url\("data:image\/png;base64,AAAA"\)'\nbackgroundSize: cover\n---\n/);
  assert.equal(out.split('AAAA').length - 1, 1, '共通背景が重複して挿入されている');
  // 本文（スライド・コメント・ノート）は一字も変わらない
  assert.equal(out.slice(out.indexOf('\n---\n\n# 1枚目')), DECK.slice(DECK.indexOf('\n---\n\n# 1枚目')));
});

test('setBackground(全体): 変更すると古い設定を置き換え、重複しない', () => {
  const first = setBackground(DECK, 'all', A, 'cover');
  const second = setBackground(first, 'all', B, 'contain');

  assert.ok(!second.includes('AAAA'));
  assert.equal(second.split('BBBB').length - 1, 1);
  assert.equal(second.split('backgroundImage').length - 1, 1);
  assert.equal(second.split('backgroundSize').length - 1, 1);
  assert.match(second, /backgroundSize: contain\n---/);
});

test('setBackground(全体): front matterが無ければmarp: trueとともに新設する', () => {
  const out = setBackground('# 題\n\n本文\n', 'all', A, 'cover');

  assert.match(out, /^---\nmarp: true\nbackgroundImage: 'url\("data:image\/png;base64,AAAA"\)'\nbackgroundSize: cover\n---\n\n# 題\n\n本文\n$/);
});

test('clearBackground(全体): 共通背景だけを消し、個別スライドの設定や他のキーを変えない', () => {
  const withGlobal = setBackground(DECK, 'all', A, 'cover');
  const withBoth = setBackground(withGlobal, 1, B, 'contain');
  const cleared = clearBackground(withBoth, 'all');

  assert.ok(!cleared.includes('AAAA'));
  assert.ok(cleared.includes('BBBB'), '個別設定が消えている');
  assert.match(cleared, /theme: gaia\npaginate: true\nheader: "部署名"\nstyle: \|\n {2}section \{ font-size: 28px; \}\n---/);
  assert.deepEqual(readBackground(cleared, 'all'), { hasImage: false, isHandwritten: false, size: null });
});

test('clearBackground(全体): 背景が無ければ何も変えない', () => {
  assert.equal(clearBackground(DECK, 'all'), DECK);
  assert.equal(clearBackground('# 題\n', 'all'), '# 題\n');
});

/* ---- 個別スライド（スポットディレクティブ） ---- */

test('setBackground(個別): 指定スライドの先頭へスポットディレクティブを書き、他のスライドは変えない', () => {
  const out = setBackground(DECK, 2, B, 'contain');

  assert.match(out, /---\n\n<!-- _backgroundImage: url\("data:image\/jpeg;base64,BBBB"\) -->\n<!-- _backgroundSize: contain -->\n\n## 3枚目\n/);
  assert.equal(out.split('BBBB').length - 1, 1);
  assert.equal(out.slice(0, out.indexOf('<!-- _backgroundImage')), DECK.slice(0, out.indexOf('<!-- _backgroundImage')));
  assert.equal(readBackground(out, 2).hasImage, true);
  assert.equal(readBackground(out, 1).hasImage, false);
});

test('setBackground(個別): 既存のディレクティブ・コメント・ノートを保持する', () => {
  const out = setBackground(DECK, 1, B, 'cover');

  assert.match(out, /<!-- _class: lead -->/);
  assert.match(out, /スピーカーノート/);
  assert.match(out, /<!-- _backgroundImage: url\("data:image\/jpeg;base64,BBBB"\) -->\n<!-- _backgroundSize: cover -->\n\n<!-- _class: lead -->/);
});

test('setBackground(個別): 変更しても重複せず、複数行コメント内の他のディレクティブは残す', () => {
  const deck = '---\nmarp: true\n---\n\n# 1\n\n---\n\n<!--\n_class: lead\n_backgroundImage: url("data:image/png;base64,OLD1")\n_backgroundSize: cover\n-->\n\n# 2\n';
  const out = setBackground(deck, 1, B, 'contain');

  assert.ok(!out.includes('OLD1'));
  assert.match(out, /<!--\n_class: lead\n-->/);
  assert.equal(out.split('_backgroundImage').length - 1, 1);
  assert.equal(readBackground(out, 1).size, 'contain');
});

test('clearBackground(個別): そのスライドだけ解除し、共通背景は残る（共通背景に戻る）', () => {
  const both = setBackground(setBackground(DECK, 'all', A, 'cover'), 1, B, 'contain');
  const cleared = clearBackground(both, 1);

  assert.equal(cleared, setBackground(DECK, 'all', A, 'cover'));
  assert.equal(readBackground(cleared, 'all').hasImage, true);
  assert.equal(readBackground(cleared, 1).hasImage, false);
});

test('clearBackground(個別): 解除しても他のディレクティブ・ノートは消えない', () => {
  const deck = '# 1\n\n---\n\n<!-- _backgroundImage: url("data:image/png;base64,X") -->\n<!-- _class: lead -->\n<!--\nノート\n-->\n\n# 2\n';
  const out = clearBackground(deck, 1);

  assert.equal(out, '# 1\n\n---\n\n<!-- _class: lead -->\n<!--\nノート\n-->\n\n# 2\n');
});

test('setBackgroundSize: 画像のある範囲の配置だけ変える（画像・他の設定は不変）', () => {
  const global = setBackground(DECK, 'all', A, 'cover');
  const changed = setBackgroundSize(global, 'all', 'contain');

  assert.match(changed, /backgroundSize: contain\n---/);
  assert.equal(changed.replace('contain', 'cover'), global);
  const slide = setBackground(DECK, 0, B, 'cover');
  assert.equal(readBackground(setBackgroundSize(slide, 0, 'contain'), 0).size, 'contain');
  // 画像が無い範囲では何も書かない
  assert.equal(setBackgroundSize(DECK, 'all', 'contain'), DECK);
  assert.equal(setBackgroundSize(DECK, 1, 'contain'), DECK);
});

test('readBackground: 設定の有無・手書き（外部・相対パス）・配置を読み取る', () => {
  const deck = '---\nmarp: true\nbackgroundImage: url(logo.png)\nbackgroundSize: contain\n---\n\n# 1\n\n---\n\n<!-- _backgroundImage: url("data:image/png;base64,Z") -->\n\n# 2\n';

  assert.deepEqual(readBackground(deck, 'all'), { hasImage: true, isHandwritten: true, size: 'contain' });
  assert.deepEqual(readBackground(deck, 1), { hasImage: true, isHandwritten: false, size: null });
  assert.deepEqual(readBackground(deck, 0), { hasImage: false, isHandwritten: false, size: null });
});

/* ---- 競合の確認 ---- */

test('checkBackground: ![bg]のあるスライドへの個別設定は理由を示して止める', () => {
  const deck = '# 1\n\n---\n\n![bg right](a.png)\n\n# 2\n';
  const check = checkBackground(deck, 1);

  assert.match(check.blocked, /!\[bg\]/);
  assert.equal(checkBackground(deck, 0).blocked, null);
});

test('checkBackground: 手書きの背景指定は、置き換える前に確認する', () => {
  const deck = '---\nmarp: true\nbackgroundImage: url(logo.png)\n---\n\n# 1\n';

  assert.match(checkBackground(deck, 'all').confirm, /置き換え/);
  assert.equal(checkBackground(setBackground(deck, 'all', A, 'cover'), 'all').confirm, null, '前回設定したdata URIは確認なしで変更できる');
});

test('checkBackground: 全体設定時、個別の背景指定があるスライドを知らせる', () => {
  const deck = '# 1\n\n---\n\n<!-- _backgroundImage: url(x.png) -->\n\n# 2\n\n---\n\n![bg](b.png)\n\n# 3\n';

  assert.deepEqual(checkBackground(deck, 'all').notes, [2, 3]);
});

test('checkBackground: headingDividerの文書ではスライドを指定した設定を止める', () => {
  const deck = '---\nmarp: true\nheadingDivider: 2\n---\n\n## A\n\n## B\n';

  assert.equal(usesHeadingDivider(deck), true);
  assert.match(checkBackground(deck, 0).blocked, /headingDivider/);
  assert.equal(usesHeadingDivider('---\nmarp: true\nheadingDivider: 0\n---\n'), false);
});

test('analyze: スライドの範囲がずれない（CRLFの文書でも同じ結果）', () => {
  const crlf = DECK.replace(/\n/g, '\r\n');

  assert.equal(countSlides(crlf), 3);
  const out = setBackground(crlf, 2, B, 'cover');
  assert.equal(out.split('BBBB').length - 1, 1);
  assert.equal(readBackground(out, 2).hasImage, true);
  assert.equal(analyze(crlf).slides.length, 3);
});

/* ---- レビュー指摘（#50）: 開始・終了記号と同じ行にあるキー、継続するローカルディレクティブ ---- */

test('clearBackground: 終了記号と同じ行の背景キーを消しても-->を失わない', () => {
  const deck = '# 1\n\n---\n\n<!--\n_class: lead\n_backgroundImage: url(old.png) -->\n\n# タイトル\n';
  const out = clearBackground(deck, 1);

  assert.equal(out, '# 1\n\n---\n\n<!--\n_class: lead\n-->\n\n# タイトル\n');
  assert.equal(countSlides(out), 2);
});

test('clearBackground: 開始記号と同じ行の背景キーを消しても<!--を失わない', () => {
  const deck = '# 1\n\n---\n\n<!-- _backgroundImage: url(old.png)\n_class: lead\n_backgroundSize: cover\n-->\n\n# タイトル\n';
  const out = clearBackground(deck, 1);

  assert.equal(out, '# 1\n\n---\n\n<!--\n_class: lead\n-->\n\n# タイトル\n');
});

test('clearBackground: 開始・終了とも背景キーと同じ行でも、残りのディレクティブを有効なコメントに保つ', () => {
  const deck = '# 1\n\n---\n\n<!-- _backgroundImage: url(old.png)\n_class: lead\n_backgroundSize: cover -->\n\n# タイトル\n';
  const out = clearBackground(deck, 1);

  assert.equal(out, '# 1\n\n---\n\n<!--\n_class: lead\n-->\n\n# タイトル\n');
});

test('setBackground(個別): 終了記号と同じ行の古い設定も、コメントを壊さず置き換える', () => {
  const deck = '# 1\n\n---\n\n<!--\n_class: lead\n_backgroundImage: url(old.png) -->\n\n# タイトル\n';
  const out = setBackground(deck, 1, B, 'contain');

  assert.ok(!out.includes('old.png'));
  assert.match(out, /<!--\n_class: lead\n-->/);
  assert.equal(countSlides(out), 2);
  assert.equal(readBackground(out, 1).size, 'contain');
});

test('clearBackground: CRLFの複数行コメントでも改行を保って組み直す', () => {
  const deck = '# 1\r\n\r\n---\r\n\r\n<!--\r\n_class: lead\r\n_backgroundImage: url(old.png) -->\r\n\r\n# T\r\n';

  assert.equal(clearBackground(deck, 1), '# 1\r\n\r\n---\r\n\r\n<!--\r\n_class: lead\r\n-->\r\n\r\n# T\r\n');
});

test('checkBackground: _なしのbackgroundImageは後ろのスライドにも効くため、開始番号を知らせる', () => {
  const deck = '# 1\n\n---\n\n<!-- backgroundImage: url(old.png) -->\n\n# 2\n\n---\n\n# 3\n';
  const check = checkBackground(deck, 'all');

  assert.equal(check.continuesFrom, 2);
  assert.deepEqual(check.notes, [], '_なしの指定はスライド単独の番号として断定しない');
  assert.equal(checkBackground('# 1\n\n---\n\n# 2\n', 'all').continuesFrom, null);
});

/* ---- 水平線で始まる本文・判別できないブロック ---- */

test('setBackground: 水平線で始まる本文には書き込まず、設定→配置変更→解除でも本文を保つ', () => {
  const body = '---\n第1章の概要です。\n---\n第2章の本文です。\n';
  const set = setBackground(body, 'all', A, 'cover');
  const resized = setBackgroundSize(set, 'all', 'contain');
  const cleared = clearBackground(resized, 'all');

  assert.equal(set, `---\nmarp: true\nbackgroundImage: 'url("${A}")'\nbackgroundSize: cover\n---\n\n${body}`);
  assert.equal(readBackground(resized, 'all').size, 'contain');
  assert.equal(cleared, `---\nmarp: true\n---\n\n${body}`);
  assert.equal(clearBackground(body, 'all'), body);

  // Marpは先頭のブロックを設定とみなして数えるため、番号の指定はfront matterを新設した後だけ使える。
  assert.equal(canTargetSlides(body), false);
  assert.ok(checkBackground(body, 0).blocked);
  assert.equal(checkBackground(body, 'all').blocked, null);
  assert.equal(canTargetSlides(set), true);
});

test('setBackground: 設定か本文か決められないブロックは変更せず、理由を示す', () => {
  for (const markdown of ['---\n本文です。\ntheme: について\n---\n', '---\ntheme: gaia\n...\n\n# A\n\n---\n\n# B\n', '---\ntheme: gaia\n...\n\n# A\n']) {
    assert.ok(checkBackground(markdown, 'all').blocked);
    assert.ok(checkBackground(markdown, 0).blocked);
    assert.equal(setBackground(markdown, 'all', A, 'cover'), markdown);
    assert.equal(clearBackground(markdown, 'all'), markdown);
  }
});
