import { TEMPLATES } from './layouts.mjs';

// Pure: reading order is top-to-bottom, then left-to-right — matches how a user
// scans a tiled screen, independent of pane creation order. Callers map herdr's
// `pane.layout` panes (`{pane_id, rect: {x, y, ...}}`) down to `{pane_id, x, y}`
// before calling this — the flattening is the live-wiring seam, not this function.
export const readingOrder = (panes) => [...panes].sort((a, b) => a.y - b.y || a.x - b.x);

// Pure: wraps in both directions over `count` presets (5 → 0 forward, 0 → 5 back).
export const nextIndex = (index, dir, count = TEMPLATES.length) => ((index + dir) % count + count) % count;

// Pure: missing file (raw == null), missing tab key, corrupt JSON, and an
// out-of-range index (e.g. a state file written by a version with more presets)
// all fall back to 0 rather than throwing or indexing TEMPLATES out of bounds.
export function parseCycleState(raw, tabId, count = TEMPLATES.length) {
  if (!raw) return 0;
  let state;
  try {
    state = JSON.parse(raw);
  } catch {
    return 0;
  }
  const v = state?.[tabId];
  return Number.isInteger(v) && v >= 0 && v < count ? v : 0;
}
