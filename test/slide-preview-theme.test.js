// slide-preview-theme.test.js
// slide-preview.jsのfront matter操作（readTheme / writeTheme）を検証する。
// テーマ切替はMarkdown本文を書き換える処理なので、本文をこわさないことを重点的に確認する。

import test from 'node:test';
import assert from 'node:assert/strict';

import { canWriteFrontMatter } from '../js/markdown-engine.js';
import { THEMES, readTheme, writeTheme } from '../js/slide-preview.js';

test('THEMES: 選択できるテーマは3種類', () => {
  assert.deepEqual(THEMES, ['default', 'gaia', 'uncover']);
});

test('readTheme: front matterのtheme行を読み取る', () => {
  assert.equal(readTheme('---\nmarp: true\ntheme: gaia\n---\n\n# A\n'), 'gaia');
  assert.equal(readTheme('---\ntheme:uncover\n---\n'), 'uncover');
  assert.equal(readTheme('---\ntheme:   gaia   \n---\n'), 'gaia');
});

test('readTheme: 引用符付きのテーマ名は引用符を外して返す', () => {
  assert.equal(readTheme('---\ntheme: "gaia"\n---\n'), 'gaia');
  assert.equal(readTheme("---\ntheme: 'uncover'\n---\n"), 'uncover');
});

test('readTheme: front matterが無い・theme未指定なら空文字', () => {
  assert.equal(readTheme('# 見出しだけ\n'), '');
  assert.equal(readTheme('---\nmarp: true\n---\n\n# A\n'), '');
});

test('readTheme: 本文中の`---`区切りをfront matterと誤認しない', () => {
  const markdown = '# 1枚目\n\n---\n\ntheme: gaia\n\n---\n';

  assert.equal(readTheme(markdown), '');
});

test('readTheme: CRLF改行のfront matterでも読み取れる', () => {
  assert.equal(readTheme('---\r\nmarp: true\r\ntheme: gaia\r\n---\r\n\r\n# A\r\n'), 'gaia');
});

test('writeTheme: front matterが無ければmarp: trueとともに新設する', () => {
  const result = writeTheme('# 見出し\n', 'gaia');

  assert.equal(result, '---\nmarp: true\ntheme: gaia\n---\n\n# 見出し\n');
  assert.equal(readTheme(result), 'gaia');
});

test('writeTheme: 既存のtheme行を置き換え、他の行と本文は変えない', () => {
  const before = '---\nmarp: true\ntheme: gaia\npaginate: true\n---\n\n# 見出し\n\n本文\n';
  const after = writeTheme(before, 'uncover');

  assert.equal(after, '---\nmarp: true\ntheme: uncover\npaginate: true\n---\n\n# 見出し\n\n本文\n');
  assert.equal(readTheme(after), 'uncover');
});

test('writeTheme: theme行が無いfront matterには追記する', () => {
  const after = writeTheme('---\nmarp: true\n---\n\n# 見出し\n', 'gaia');

  assert.equal(after, '---\nmarp: true\ntheme: gaia\n---\n\n# 見出し\n');
});

test('writeTheme: 空のfront matterにもtheme行を書き込める', () => {
  const after = writeTheme('---\n\n---\n\n# 見出し\n', 'gaia');

  assert.equal(readTheme(after), 'gaia');
  assert.match(after, /# 見出し\n$/);
});

test('writeTheme: 本文中の`---`より前にfront matterを新設する', () => {
  const before = '# 1枚目\n\n---\n\n# 2枚目\n';
  const after = writeTheme(before, 'gaia');

  assert.ok(after.startsWith('---\nmarp: true\ntheme: gaia\n---\n\n'));
  assert.ok(after.endsWith(before));
});

test('writeTheme: 繰り返し適用してもtheme行は増えない', () => {
  let markdown = '# 見出し\n';
  ['gaia', 'uncover', 'default'].forEach((theme) => {
    markdown = writeTheme(markdown, theme);
  });

  assert.equal((markdown.match(/^theme:/gm) || []).length, 1);
  assert.equal(readTheme(markdown), 'default');
});

test('writeTheme: 水平線で始まる本文には書き込まず、先頭にfront matterを新設する', () => {
  for (const before of ['---\n第1章の概要です。\n---\n第2章の本文です。\n', '---\n\n担当: 総務課\n\n---\n\n本文\n']) {
    const after = writeTheme(before, 'gaia');

    assert.equal(after, `---\nmarp: true\ntheme: gaia\n---\n\n${before}`);
    assert.equal(readTheme(after), 'gaia');
    assert.equal(writeTheme(after, 'uncover'), after.replace('gaia', 'uncover'));
  }
});

test('writeTheme: 設定か本文か決められないブロックは変更しない', () => {
  for (const before of ['---\n本文です。\ntheme: について\n---\n', '---\ntheme: gaia\n...\n\n# A\n\n---\n\n# B\n', '---\ndate: 2026-12-01\n---\n\n# A\n']) {
    assert.equal(writeTheme(before, 'uncover'), before);
  }
});

test('writeTheme: 通常と違う形で閉じた設定には、後ろにスライド区切りが無くても書き込まない', () => {
  const settings = 'marp: true\ntheme: gaia\n';
  for (const [open, close] of [['---', '...'], ['---', '----'], ['---', '  ---'], ['----', '----'], ['----', '---'], ['---', '']]) {
    for (const rest of ['\n# 会議資料\n', ...(close ? ['\n# 会議資料\n\n---\n\n# 2枚目\n'] : [])]) {
      for (const before of [`${open}\n${settings}${close}\n${rest}`, `${open}\n${settings}${close}\n${rest}`.replace(/\n/g, '\r\n')]) {
        assert.equal(canWriteFrontMatter(before), false, JSON.stringify(before));
        assert.equal(writeTheme(before, 'uncover'), before);
        assert.equal(readTheme(before), 'gaia');
      }
    }
  }
});

test('writeTheme: 水平線で始まる本文は、閉じ方によらず前にfront matterを新設する', () => {
  for (const before of ['---\n本文です。\n', '---\n本文です。\n...\n\n# A\n', '----\n本文です。\n----\n', '---\nTEL: 098\n\n本文\n', '---\n---\n\n# A\n']) {
    assert.equal(writeTheme(before, 'gaia'), `---\nmarp: true\ntheme: gaia\n---\n\n${before}`);
  }
});

test('writeTheme: 複数行のstyle・配列を含むfront matterを保ってtheme行だけを加える', () => {
  const settings = '---\nmarp: true\nstyle: |\n  section {\n    color: red;\n  }\nclass:\n- lead\n';
  const rest = '---\n\n# 見出し\n\n<!-- ノート -->\n';

  assert.equal(writeTheme(settings + rest, 'gaia'), `${settings}theme: gaia\n${rest}`);
});
