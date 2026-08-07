import { comb, grid, mainLeft } from './reshape.mjs';

const leaf = (id) => ({ type: 'pane', pane_id: id });

// main across the top, everyone else in one row underneath.
export const mainTop = (mainId, ids, ratio = 0.6) =>
  ids.length === 0
    ? leaf(mainId)
    : { type: 'split', direction: 'down', ratio, first: leaf(mainId), second: comb(ids.map(leaf), 'right') };

// The editor's menu. `main: true` means the template has a distinguished pane
// whose share the ratio control drives; the others ignore `ratio` entirely.
export const TEMPLATES = [
  {
    id: 'main-left',
    title: 'Main left + right column',
    hint: 'orchestrator left, workers stacked right',
    main: true,
    build: (m, o, { ratio }) => mainLeft(m, o, ratio, 1),
  },
  {
    id: 'main-left-grid',
    title: 'Main left + right grid',
    hint: 'workers in 2 rows, columns as needed',
    main: true,
    build: (m, o, { ratio }) => mainLeft(m, o, ratio, 2),
  },
  {
    id: 'main-top',
    title: 'Main top + bottom row',
    hint: 'orchestrator on top, workers side by side',
    main: true,
    build: (m, o, { ratio }) => mainTop(m, o, ratio),
  },
  {
    id: 'columns',
    title: 'Even columns',
    hint: 'every pane a full-height column',
    main: false,
    build: (m, o) => comb([m, ...o].map(leaf), 'right'),
  },
  {
    id: 'rows',
    title: 'Even rows',
    hint: 'every pane a full-width row',
    main: false,
    build: (m, o) => comb([m, ...o].map(leaf), 'down'),
  },
  {
    id: 'grid',
    title: 'Even grid (2 rows)',
    hint: 'column-major, odd pane takes a full column',
    main: false,
    build: (m, o) => grid([m, ...o], 2),
  },
];

// Pure: the tree as pixel rects inside `box`. Children overlap by one cell on the
// split edge so the preview draws a single shared border instead of two adjacent
// lines — the same reason herdr's own panes share a border column.
export function rects(node, box, out = []) {
  if (node.type === 'pane') {
    out.push({ pane_id: node.pane_id, ...box });
    return out;
  }
  const horizontal = node.direction === 'right';
  const total = horizontal ? box.w : box.h;
  const firstSize = Math.max(2, Math.min(total - 1, Math.round(total * node.ratio)));
  const first = horizontal ? { ...box, w: firstSize } : { ...box, h: firstSize };
  const second = horizontal
    ? { ...box, x: box.x + firstSize - 1, w: box.w - firstSize + 1 }
    : { ...box, y: box.y + firstSize - 1, h: box.h - firstSize + 1 };
  rects(node.first, first, out);
  rects(node.second, second, out);
  return out;
}

const N = 1;
const S = 2;
const E = 4;
const W = 8;
// Every cell is the set of directions its border continues in, so two boxes that
// share an edge resolve to one junction (├ ┬ ┼ …) instead of overwriting.
const CHARS = {
  [N | S]: '│', [E | W]: '─', [S | E]: '┌', [S | W]: '┐', [N | E]: '└', [N | W]: '┘',
  [N | S | E]: '├', [N | S | W]: '┤', [S | E | W]: '┬', [N | E | W]: '┴', [N | S | E | W]: '┼',
  [N]: '│', [S]: '│', [E]: '─', [W]: '─',
};

const bit = (m, x, y, b) => {
  if (y < 0 || y >= m.length || x < 0 || x >= m[0].length) return;
  m[y][x] |= b;
};

// Pure: `tree` drawn as box art, `height` lines of exactly `width` chars.
export function thumbnail(tree, width, height, labelOf = () => '') {
  const mask = Array.from({ length: height }, () => Array(width).fill(0));
  const text = Array.from({ length: height }, () => Array(width).fill(null));
  for (const r of rects(tree, { x: 0, y: 0, w: width, h: height })) {
    const x2 = r.x + r.w - 1;
    const y2 = r.y + r.h - 1;
    for (let x = r.x; x <= x2; x++) {
      const ends = (x > r.x ? W : 0) | (x < x2 ? E : 0);
      bit(mask, x, r.y, ends);
      bit(mask, x, y2, ends);
    }
    for (let y = r.y; y <= y2; y++) {
      const ends = (y > r.y ? N : 0) | (y < y2 ? S : 0);
      bit(mask, r.x, y, ends);
      bit(mask, x2, y, ends);
    }
    const label = String(labelOf(r.pane_id) ?? '').slice(0, Math.max(0, r.w - 2));
    const ly = r.y + Math.floor(r.h / 2);
    const lx = r.x + 1 + Math.max(0, Math.floor((r.w - 2 - label.length) / 2));
    for (let i = 0; i < label.length; i++) if (text[ly]) text[ly][lx + i] = label[i];
  }
  return mask.map((row, y) => row.map((m, x) => text[y][x] ?? CHARS[m] ?? ' ').join(''));
}
