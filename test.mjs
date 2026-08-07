import assert from 'node:assert/strict';

import { leaves, planInPlace, planMoves, SCRATCH, TAB } from './herdr.mjs';
import { mainTop, rects, TEMPLATES, thumbnail } from './layouts.mjs';
import { comb, grid, mainLeft } from './reshape.mjs';

const leaf = (id) => ({ type: 'pane', pane_id: id });
const split = (direction, ratio, first, second) => ({ type: 'split', direction, ratio, first, second });

let passed = 0;
const t = (name, fn) => {
  fn();
  passed++;
  console.log('ok -', name);
};

// Ported from herdr-layout-tools' test.mjs — verifies the vendored copy of
// herdr.mjs/layouts.mjs/reshape.mjs is intact before any new code builds on it.

// comb(): equal sizes via 1/n ratios (top=1/3, nested=1/2 ⇒ thirds)
t('comb equal ratios', () => {
  assert.deepEqual(comb(['a', 'b', 'c'].map(leaf), 'down'), {
    type: 'split',
    direction: 'down',
    ratio: 1 / 3,
    first: { type: 'pane', pane_id: 'a' },
    second: {
      type: 'split',
      direction: 'down',
      ratio: 1 / 2,
      first: { type: 'pane', pane_id: 'b' },
      second: { type: 'pane', pane_id: 'c' },
    },
  });
});

// grid(): column-major — fill columns of `rows`, leftover odd pane is a full-height column
t('grid: column-major, odd pane is a full-height column', () => {
  const g = grid(['a', 'b', 'c'], 2); // col1=[a,b] stacked, col2=[c] full height
  assert.equal(g.direction, 'right'); // columns side by side
  assert.equal(g.first.direction, 'down'); // first column is a stacked pair
  assert.deepEqual(leaves(g.first), ['a', 'b']);
  assert.deepEqual(g.second, { type: 'pane', pane_id: 'c' }); // odd one: unsplit, full height
});

t('grid: even count fills every column', () => {
  const g = grid(['a', 'b', 'c', 'd'], 2); // two full columns
  assert.deepEqual(leaves(g.first), ['a', 'b']);
  assert.deepEqual(leaves(g.second), ['c', 'd']);
});

// reshape: main seeds the new tab, others fill an equal-height right column in order
t('reshape plan', () => {
  assert.deepEqual(planMoves(mainLeft('M', ['A', 'B', 'C'], 0.6)), [
    ['pane', 'move', 'M', '--new-tab', '--focus'],
    ['pane', 'move', 'A', '--tab', TAB, '--split', 'right', '--target-pane', 'M', '--ratio', '0.6', '--no-focus'],
    [
      'pane',
      'move',
      'B',
      '--tab',
      TAB,
      '--split',
      'down',
      '--target-pane',
      'A',
      '--ratio',
      String(1 / 3),
      '--no-focus',
    ],
    ['pane', 'move', 'C', '--tab', TAB, '--split', 'down', '--target-pane', 'B', '--ratio', '0.5', '--no-focus'],
  ]);
});

// applyTree: a pane below a horizontal split must be placed BEFORE that split is
// subdivided, else it would attach to one cell instead of the whole top region.
t('applyTree replay keeps topology', () => {
  const tree = split('down', 0.5, split('right', 0.5, leaf('A'), leaf('B')), leaf('C'));
  assert.deepEqual(planMoves(tree), [
    ['pane', 'move', 'A', '--new-tab', '--focus'],
    ['pane', 'move', 'C', '--tab', TAB, '--split', 'down', '--target-pane', 'A', '--ratio', '0.5', '--no-focus'],
    ['pane', 'move', 'B', '--tab', TAB, '--split', 'right', '--target-pane', 'A', '--ratio', '0.5', '--no-focus'],
  ]);
});

// in-place: park every non-main pane in a scratch tab, replay into the ORIGINAL
// tab — no move ever targets the pane's own tab, and the tab id never changes.
t('planInPlace parks then replays into the original tab', () => {
  assert.deepEqual(planInPlace(mainLeft('M', ['A', 'B'], 0.6), 'w1:t1'), [
    ['pane', 'move', 'A', '--new-tab', '--label', 'reshaping', '--no-focus'],
    ['pane', 'move', 'B', '--tab', SCRATCH, '--split', 'down', '--target-pane', 'A', '--no-focus'],
    ['pane', 'move', 'A', '--tab', 'w1:t1', '--split', 'right', '--target-pane', 'M', '--ratio', '0.6', '--no-focus'],
    ['pane', 'move', 'B', '--tab', 'w1:t1', '--split', 'down', '--target-pane', 'A', '--ratio', '0.5', '--no-focus'],
  ]);
});

t('label adds --label to seed', () => {
  assert.deepEqual(planMoves({ type: 'pane', pane_id: 'X' }, { label: 'dev' })[0], [
    'pane',
    'move',
    'X',
    '--new-tab',
    '--label',
    'dev',
    '--focus',
  ]);
});

// layouts: preview rects share one cell on the split edge, so neighbours draw a
// single border between them instead of two adjacent lines.
t('rects share the split edge', () => {
  const r = rects(split('right', 0.5, leaf('A'), leaf('B')), { x: 0, y: 0, w: 20, h: 6 });
  assert.deepEqual(r, [
    { pane_id: 'A', x: 0, y: 0, w: 10, h: 6 },
    { pane_id: 'B', x: 9, y: 0, w: 11, h: 6 },
  ]);
});

t('rects keep every pane at least 2 cells wide', () => {
  const r = rects(split('right', 0.01, leaf('A'), leaf('B')), { x: 0, y: 0, w: 10, h: 4 });
  assert.ok(r.every((b) => b.w >= 2 && b.h >= 2));
});

t('thumbnail is a fixed-size grid with labels inside', () => {
  const art = thumbnail(mainLeft('M', ['A'], 0.5), 20, 5, (id) => id);
  assert.equal(art.length, 5);
  assert.ok(art.every((l) => l.length === 20));
  assert.ok(art.join('\n').includes('M'), 'main pane labelled');
  assert.ok(art.join('\n').includes('A'), 'worker pane labelled');
});

// every template must produce a tree containing exactly the panes it was given
t('templates keep every pane exactly once', () => {
  for (const tpl of TEMPLATES) {
    const tree = tpl.build('M', ['A', 'B'], { ratio: 0.6 });
    assert.deepEqual(leaves(tree).sort(), ['A', 'B', 'M'], `${tpl.id} keeps all panes`);
  }
});

t('main templates honour the ratio, even ones ignore it', () => {
  const main = TEMPLATES.filter((x) => x.main);
  for (const tpl of main) assert.equal(tpl.build('M', ['A'], { ratio: 0.35 }).ratio, 0.35, tpl.id);
  const even = TEMPLATES.find((x) => x.id === 'columns');
  assert.equal(even.build('M', ['A'], { ratio: 0.35 }).ratio, 0.5);
});

t('mainTop puts workers in a row under main', () => {
  const tree = mainTop('M', ['A', 'B'], 0.6);
  assert.equal(tree.direction, 'down');
  assert.deepEqual(tree.first, { type: 'pane', pane_id: 'M' });
  assert.equal(tree.second.direction, 'right');
});

console.log(`\n${passed} passed`);
