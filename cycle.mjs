import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { applyTreeInPlace, arg, herdr } from './herdr.mjs';
import { TEMPLATES } from './layouts.mjs';

// Pure: reading order is top-to-bottom, then left-to-right — matches how a user
// scans a tiled screen, independent of pane creation order. Callers map herdr's
// `pane.layout` panes (`{pane_id, rect: {x, y, ...}}`) down to `{pane_id, x, y}`
// before calling this — the flattening is the live-wiring seam, not this function.
export const readingOrder = (panes) => [...panes].sort((a, b) => a.y - b.y || a.x - b.x);

// Pure: wraps in both directions over `count` presets (5 → 0 forward, 0 → 5 back).
export const nextIndex = (index, dir, count = TEMPLATES.length) => ((index + dir) % count + count) % count;

// Shared by parseCycleState and writeState: any raw content that isn't a JSON
// object — missing, corrupt, or valid JSON of the wrong shape (a bare number,
// a string, null) — reads as empty rather than throwing or being kept as-is.
function parseState(raw) {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

// Pure: missing file (raw == null), missing tab key, corrupt/non-object JSON,
// and an out-of-range index (e.g. a state file written by a version with more
// presets) all fall back to 0 rather than throwing or indexing TEMPLATES out
// of bounds.
export function parseCycleState(raw, tabId, count = TEMPLATES.length) {
  const v = parseState(raw)[tabId];
  return Number.isInteger(v) && v >= 0 && v < count ? v : 0;
}

// Pure: the composition step main() used to do inline — turns a live `layout`
// (from `pane.layout`) plus raw state-file content into the next arrangement.
// Main pane is re-resolved to whichever pane is focused right now, not sticky.
export function planCycle(layout, rawState, dir, { ratio = 0.6 } = {}) {
  const mainPane = layout.focused_pane_id;
  const others = readingOrder(layout.panes.map((p) => ({ pane_id: p.pane_id, x: p.rect.x, y: p.rect.y })))
    .filter((p) => p.pane_id !== mainPane)
    .map((p) => p.pane_id);

  const index = parseCycleState(rawState, layout.tab_id);
  const next = nextIndex(index, dir);
  const template = TEMPLATES[next];

  return { tree: template.build(mainPane, others, { ratio }), next, template };
}

function statePath() {
  const dir = process.env.HERDR_PLUGIN_STATE_DIR;
  return dir ? path.join(dir, 'cycle-state.json') : undefined;
}

// I/O boundary: ENOENT (no state file yet) reads as "no state", same as an
// empty string would parse — every other error still throws.
function readStateRaw(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return undefined;
    throw err;
  }
}

// Merge `index` into the existing state under `tabId`, preserving every other
// tab's entry. Two invocations racing on the same tab (e.g. a double keypress)
// can both read before either writes and drop one step — acceptable for a
// single-user local plugin with no cross-process lock in Node's stdlib.
function writeState(file, tabId, index) {
  const state = parseState(readStateRaw(file));
  state[tabId] = index;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(state));
}

function main() {
  const dir = Number(arg('--dir') ?? 1);
  if (dir !== 1 && dir !== -1) {
    console.error('cycle: --dir must be 1 or -1');
    process.exit(1);
  }
  if (!process.env.HERDR_PANE_ID) {
    console.error('cycle: needs HERDR_PANE_ID (run as a pane-context plugin action)');
    process.exit(1);
  }
  const file = statePath();
  if (!file) {
    console.error('cycle: needs HERDR_PLUGIN_STATE_DIR (run as a herdr plugin action)');
    process.exit(1);
  }

  const layout = herdr('pane', 'layout', '--pane', process.env.HERDR_PANE_ID).result.layout;
  if (layout.panes.length <= 1) {
    console.log('cycle: single pane, nothing to do');
    return;
  }

  const { tree, next, template } = planCycle(layout, readStateRaw(file), dir);
  const position = next + 1;

  applyTreeInPlace(tree);
  writeState(file, layout.tab_id, next);
  console.log(`cycle: tab=${layout.tab_id} -> ${template.id} (${position}/${TEMPLATES.length})`);

  // Best-effort presentation, not correctness — the reflow and persisted index
  // are already done by this point, so a failed toast must never turn a
  // successful cycle into a non-zero exit. herdr itself already reports a
  // suppressed/rate-limited/disabled toast as a normal `shown: false` result
  // (exit 0, no throw) — what actually throws here is execFileSync failing
  // outright: no herdr server reachable, or a client/server protocol
  // mismatch. Both are real errors, so log them instead of swallowing silently.
  try {
    herdr('notification', 'show', template.title, '--body', `${position} of ${TEMPLATES.length}`);
  } catch (err) {
    console.error(`cycle: notification failed: ${err.message}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
