import { execFileSync } from 'node:child_process';
import net from 'node:net';

const BIN = process.env.HERDR_BIN_PATH || 'herdr';

// Run a herdr CLI command, return its parsed JSON result (or null).
export function herdr(...args) {
  const out = execFileSync(BIN, args, { encoding: 'utf8' });
  return out.trim() ? JSON.parse(out) : null;
}

// Call a socket-only method. layout.export has no CLI surface, only the socket.
export function socket(method, params = {}) {
  return new Promise((resolve, reject) => {
    const c = net.connect(process.env.HERDR_SOCKET_PATH);
    let buf = '';
    c.on('connect', () => c.write(JSON.stringify({ id: '1', method, params }) + '\n'));
    c.on('data', (d) => {
      buf += d;
      const nl = buf.indexOf('\n');
      if (nl < 0) return;
      c.end();
      const msg = JSON.parse(buf.slice(0, nl));
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    });
    c.on('error', reject);
  });
}

export const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

// Fraction the FIRST (left/top) child keeps when splitting. If calibration shows
// herdr's --ratio means the NEW pane's share instead, flip to `1 - r` here once.
export const firstRatio = (r) => r;

export const leftmostLeaf = (n) => (n.type === 'pane' ? n.pane_id : leftmostLeaf(n.first));

export const leaves = (n) => (n.type === 'pane' ? [n.pane_id] : [...leaves(n.first), ...leaves(n.second)]);

export const TAB = '<TAB>'; // placeholder for the new tab id, resolved at execution time

// Pure: ordered herdr-arg lists that rebuild `tree`. Pre-order replay splits the
// single anchor pane before subdividing either side, so each split lands right.
export function planMoves(tree, { label } = {}) {
  const seed = leftmostLeaf(tree);
  const moves = [['pane', 'move', seed, '--new-tab', ...(label ? ['--label', label] : []), '--focus']];
  const visit = (node) => {
    if (node.type === 'pane') return;
    moves.push([
      'pane',
      'move',
      leftmostLeaf(node.second),
      '--tab',
      TAB,
      '--split',
      node.direction,
      '--target-pane',
      leftmostLeaf(node),
      '--ratio',
      String(firstRatio(node.ratio)),
      '--no-focus',
    ]);
    visit(node.first);
    visit(node.second);
  };
  visit(tree);
  return moves;
}

// Rebuild `tree` in a fresh tab by MOVING live panes — processes keep running.
// node: {type:'pane',pane_id} | {type:'split',direction:'right'|'down',ratio,first,second}
export function applyTree(tree, { label } = {}) {
  const [seedMove, ...rest] = planMoves(tree, { label });
  herdr(...seedMove);
  const tab = herdr('pane', 'get', leftmostLeaf(tree)).result.pane.tab_id;
  for (const m of rest) herdr(...m.map((a) => (a === TAB ? tab : a)));
  return tab;
}

export const SCRATCH = '<SCRATCH>'; // placeholder for the scratch tab id, resolved at execution time

// Pure: moves that rebuild `tree` inside `tab` itself, so tab id and pane ids
// survive. herdr rejects same-tab moves, so every non-seed pane parks in a
// scratch tab first (its shape is irrelevant), then replays into the original.
export function planInPlace(tree, tab) {
  const others = leaves(tree).filter((id) => id !== leftmostLeaf(tree));
  const park = others.map((id, i) =>
    i === 0
      ? ['pane', 'move', id, '--new-tab', '--label', 'reshaping', '--no-focus']
      : ['pane', 'move', id, '--tab', SCRATCH, '--split', 'down', '--target-pane', others[0], '--no-focus']
  );
  const replay = planMoves(tree)
    .slice(1)
    .map((m) => m.map((a) => (a === TAB ? tab : a)));
  return [...park, ...replay];
}

// Rebuild `tree` in the tab it already lives in — processes, tab id, and pane
// ids all survive. The scratch tab auto-closes when its last pane moves out.
// A zoomed tab silently blocks every pane move (reason: zoomed_tab), turning
// the whole rebuild into a no-op — so unzoom first.
export function applyTreeInPlace(tree) {
  const seed = leftmostLeaf(tree);
  const { layout } = herdr('pane', 'layout', '--pane', seed).result;
  if (layout.zoomed) herdr('pane', 'zoom', seed, '--off');
  const tab = layout.tab_id;
  let scratch;
  for (const m of planInPlace(tree, tab)) {
    herdr(...m.map((a) => (a === SCRATCH ? scratch : a)));
    scratch ??= herdr('pane', 'get', m[2]).result.pane.tab_id;
  }
  herdr('tab', 'focus', tab);
  return tab;
}
