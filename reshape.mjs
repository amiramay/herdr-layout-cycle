import { applyTreeInPlace, arg, herdr } from './herdr.mjs';

const leaf = (id) => ({ type: 'pane', pane_id: id });

// Equal splits of `nodes` along `direction` ('down' = stacked rows, 'right' = side-by-side columns).
export function comb(nodes, direction) {
  if (nodes.length === 1) return nodes[0];
  return {
    type: 'split',
    direction,
    ratio: 1 / nodes.length,
    first: nodes[0],
    second: comb(nodes.slice(1), direction),
  };
}

// Right side as a grid, column-major: fill each column top-to-bottom with up to
// `rows` panes, columns as needed. A leftover odd pane fills its column full-height
// (a stack of one = no split). 3 panes / 2 rows ⇒ col1 = [a,b], col2 = [c] full height.
export function grid(ids, rows) {
  const columns = [];
  for (let i = 0; i < ids.length; i += rows) columns.push(ids.slice(i, i + rows));
  return comb(
    columns.map((col) => comb(col.map(leaf), 'down')),
    'right'
  );
}

// main on the left; the rest as a single column (rows = 1) or a `rows`-row grid.
export function mainLeft(mainId, ids, width = 0.6, rows = 1) {
  if (ids.length === 0) return leaf(mainId);
  const right = rows > 1 ? grid(ids, rows) : comb(ids.map(leaf), 'down');
  return { type: 'split', direction: 'right', ratio: width, first: leaf(mainId), second: right };
}

function main() {
  const mainPane = arg('--pane') || process.env.HERDR_PANE_ID;
  if (!mainPane) {
    console.error('reshape: need --pane <id> or HERDR_PANE_ID');
    process.exit(1);
  }
  const mainWidth = Number(arg('--main-width') ?? 0.6);
  const rows = Math.max(1, Number(arg('--rows') ?? 1));
  const layout = herdr('pane', 'layout', '--pane', mainPane).result.layout;
  if (layout.panes.length <= 1) {
    console.log('reshape: single pane, nothing to do');
    return;
  }
  const others = layout.panes
    .filter((p) => p.pane_id !== mainPane)
    .sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x)
    .map((p) => p.pane_id);

  const tab = applyTreeInPlace(mainLeft(mainPane, others, mainWidth, rows));
  const label = arg('--label');
  if (label) herdr('tab', 'rename', tab, label);
  console.log(
    `reshaped in place: tab=${tab} unchanged, main=${mainPane} (left ${mainWidth}), right ${rows > 1 ? `${rows}-row grid` : 'column'}=[${others.join(', ')}]`
  );
}

if (import.meta.url === `file://${process.argv[1]}`) main();
