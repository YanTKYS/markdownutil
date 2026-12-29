// slide-background.test.js
// slide-background.js（背景画像のMarkdownへの読み書き）を検証する。
// DOMを使わない純粋な関数なので、架空の小さなMarkdownとdata URIだけで確認できる。

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  checkBackground,
  clearBackground,
  hasSlideBackgrounds,
  readBackground,
  setBackground,
  setBackgroundSize,
  toImageDataUri,
} from '../js/slide-background.js';

const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const A = 'data:image/png;base64,AAAA';
const B = 'data:image/jpeg;base64,BBBB';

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

/* ---- 共通背景（front matter） ---- */

test('setBackground: front matterへ1回だけ書き、既存のfront matterを保持する', () => {
  const out = setBackground(DECK, A, 'cover');

  assert.match(out, /^---\nmarp: true\ntheme: gaia\npaginate: true\nheader: "部署名"\nstyle: \|\n {2}section \{ font-size: 28px; \}\nbackgroundImage: 'url\("data:image\/png;base64,AAAA"\)'\nbackgroundSize: cover\n---\n/);
  assert.equal(out.split('AAAA').length - 1, 1, '共通背景が重複して挿入されている');
  // 本文（スライド・コメント・ノート）は一字も変わらない
  assert.equal(out.slice(out.indexOf('\n---\n\n# 1枚目')), DECK.slice(DECK.indexOf('\n---\n\n# 1枚目')));
});

test('setBackground: 変更すると古い設定を置き換え、重複しない', () => {
  const first = setBackground(DECK, A, 'cover');
  const second = setBackground(first, B, 'contain');

  assert.ok(!second.includes('AAAA'));
  assert.equal(second.split('BBBB').length - 1, 1);
  assert.equal(second.split('backgroundImage').length - 1, 1);
  assert.equal(second.split('backgroundSize').length - 1, 1);
  assert.match(second, /backgroundSize: contain\n---/);
});

test('setBackground: front matterが無ければmarp: trueとともに新設する', () => {
  const out = setBackground('# 題\n\n本文\n', A, 'cover');

  assert.match(out, /^---\nmarp: true\nbackgroundImage: 'url\("data:image\/png;base64,AAAA"\)'\nbackgroundSize: cover\n---\n\n# 題\n\n本文\n$/);
});

test('clearBackground: 共通背景だけを消し、他のキーを変えない（設定→配置変更→解除で元に戻る）', () => {
  const cleared = clearBackground(setBackgroundSize(setBackground(DECK, A, 'cover'), 'contain'));

  assert.equal(cleared, DECK);
  assert.deepEqual(readBackground(cleared), { hasImage: false, isHandwritten: false, size: null });
});

test('clearBackground: 背景が無ければ何も変えない', () => {
  assert.equal(clearBackground(DECK), DECK);
  assert.equal(clearBackground('# 題\n'), '# 題\n');
});

test('setBackgroundSize: 配置だけ変える（画像・他の設定は不変。画像が無ければ何も書かない）', () => {
  const set = setBackground(DECK, A, 'cover');

  assert.equal(setBackgroundSize(set, 'contain'), setBackground(DECK, A, 'contain'));
  assert.equal(setBackgroundSize(set, 'invalid'), set);
  assert.equal(setBackgroundSize(DECK, 'contain'), DECK);
});

test('readBackground: 設定の有無・手書き（外部・相対パス）・配置を読み取る', () => {
  const deck = '---\nmarp: true\nbackgroundImage: url(logo.png)\nbackgroundSize: contain\n---\n\n# 1\n';

  assert.deepEqual(readBackground(deck), { hasImage: true, isHandwritten: true, size: 'contain' });
  assert.deepEqual(readBackground(setBackground(deck, A)), { hasImage: true, isHandwritten: false, size: 'cover' });
  assert.equal(readBackground('---\nmarp: true\nbackgroundImage: none\n---\n').hasImage, false);
  // スライドごとの指定は、共通背景として扱わない
  assert.equal(readBackground('# 1\n\n<!-- _backgroundImage: url(a.png) -->\n').hasImage, false);
});

test('checkBackground: 手書きの背景指定は、置き換える前に確認する', () => {
  const deck = '---\nmarp: true\nbackgroundImage: url(logo.png)\n---\n\n# 1\n';

  assert.match(checkBackground(deck).confirm, /置き換え/);
  assert.equal(checkBackground(setBackground(deck, A, 'cover')).confirm, null, '前回設定したdata URIは確認なしで変更できる');
});

/* ---- スライドごとの背景指定を含む既存の原稿との互換性 ---- */

// 旧版の個別設定・手書きの指定・headingDivider・コード内の区切り・ノートを含む原稿の本文。
const LEGACY_BODY = [
  '',
  `<!-- _backgroundImage: url("${B}") -->`,
  '<!-- _backgroundSize: contain -->',
  '',
  '# 旧版で設定した背景',
  '',
  '<!--',
  'スピーカーノート',
  '---',
  '-->',
  '',
  '---',
  '',
  '<!--',
  '_class: lead',
  '_backgroundImage: url(old.png) -->',
  '',
  '## 手書きの指定',
  '',
  '```markdown',
  '---',
  'backgroundImage: url(sample.png)',
  '```',
  '',
  '***',
  '',
  '![bg right:40%](a.png)',
  '',
  '<!-- backgroundImage: url(rest.png) -->',
  '',
  '## 分割背景  ',
  '',
].join('\n');

test('共通背景の設定・配置変更・解除で、スライドごとの背景指定・本文・ノートを変えない', () => {
  const deck = `---\nmarp: true\ntheme: uncover\nheadingDivider: 2\n---\n${LEGACY_BODY}`;
  const set = setBackground(deck, A, 'cover');
  const resized = setBackgroundSize(set, 'contain');

  for (const [markdown, size] of [[set, 'cover'], [resized, 'contain']]) {
    assert.equal(markdown, `---\nmarp: true\ntheme: uncover\nheadingDivider: 2\nbackgroundImage: 'url("${A}")'\nbackgroundSize: ${size}\n---\n${LEGACY_BODY}`);
  }
  assert.equal(clearBackground(resized), deck);
  assert.equal(clearBackground(deck), deck, '共通背景が無ければ、スライドごとの指定があっても何も変えない');
});

test('hasSlideBackgrounds: 共通背景より優先される、スライドごとの背景指定の有無を調べる', () => {
  for (const body of [
    '<!-- _backgroundImage: url(x.png) -->',
    '<!-- backgroundImage: url(x.png) -->',
    '<!--\n_class: lead\n_backgroundSize: contain -->',
    '本文 <!-- _backgroundImage: url(x.png) -->',
    '![bg](b.png)',
    '![bg right:40%](b.png)',
  ]) {
    assert.equal(hasSlideBackgrounds(`# 1\n\n---\n\n${body}\n\n# 2\n`), true, body);
  }
  for (const body of [
    '本文',
    '![図](b.png)',
    '<!-- 背景は backgroundImage: で指定する -->',
    '```\n<!-- _backgroundImage: url(x.png) -->\n![bg](b.png)\n```',
    '`![bg](b.png)`',
  ]) {
    assert.equal(hasSlideBackgrounds(`# 1\n\n---\n\n${body}\n\n# 2\n`), false, body);
  }
  assert.equal(hasSlideBackgrounds(setBackground(DECK, A)), false, 'front matterの共通背景は数えない');
});

/* ---- 水平線で始まる本文・判別できないブロック ---- */

test('setBackground: 水平線で始まる本文には書き込まず、設定→配置変更→解除でも本文を保つ', () => {
  const body = '---\n第1章の概要です。\n---\n第2章の本文です。\n';
  assert.equal(checkBackground(body).blocked, null);
  const set = setBackground(body, A, 'cover');
  const resized = setBackgroundSize(set, 'contain');
  const cleared = clearBackground(resized);

  assert.equal(set, `---\nmarp: true\nbackgroundImage: 'url("${A}")'\nbackgroundSize: cover\n---\n\n${body}`);
  assert.equal(readBackground(resized).size, 'contain');
  assert.equal(cleared, `---\nmarp: true\n---\n\n${body}`);
  assert.equal(clearBackground(body), body);
});

test('設定か本文か決められないブロックや、Marp以外の設定は変更せず、理由を示す', () => {
  for (const markdown of [
    '---\n本文です。\ntheme: について\n---\n',
    '---\ntheme: gaia\n...\n\n# A\n\n---\n\n# B\n',
    '---\ntheme: gaia\n...\n\n# A\n',
    '---\ndate: 2026-01-01\n---\n\n# A\n',
  ]) {
    assert.ok(checkBackground(markdown).blocked);
    assert.equal(setBackground(markdown, A, 'cover'), markdown);
    assert.equal(setBackgroundSize(markdown, 'contain'), markdown);
    assert.equal(clearBackground(markdown), markdown);
  }
});
