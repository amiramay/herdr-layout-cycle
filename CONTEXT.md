# herdr-layout-cycle

A herdr plugin that rearranges the panes of the focused tab into preset arrangements, and rotates through those presets on repeated keypresses.

## Language

**Arrangement preset**:
One of the plugin's named, deterministic pane-arrangement algorithms (`main-left`, `main-left-grid`, `main-top`, `columns`, `rows`, `grid`). Distinct from herdr's own API-level `Layout`/`LayoutDescription` types, which describe the *current, arbitrary* pane tree for verbatim export/import — a preset instead *generates* a tree shape from whatever panes exist.
_Avoid_: Layout (reserved for herdr's own API concept), template (used only for the preset's `TEMPLATES` entry, not as a synonym).

**Cycle index**:
The position, per tab, in the ordered list of arrangement presets — advances by one (or minus one, reverse) on each cycle keypress and wraps around. Persisted across separate plugin invocations under `HERDR_PLUGIN_STATE_DIR`.

**Main pane**:
The distinguished pane that a `main-*` preset gives a larger, singular region to (e.g. the left column in `main-left`). Re-resolved to the currently-focused pane on every cycle step, not stored as sticky state.

**Reading order**:
The deterministic ordering of a tab's panes used to build a preset's tree — sorted by each pane's rect `y` then `x` (top-to-bottom, left-to-right). Shared by every preset so cycling produces a stable, predictable shape.

**In-place reflow**:
Rebuilding a tab's pane tree into a new shape while preserving the tab id, every pane id, and every pane's running process — via the scratch-tab park-and-replay technique, not `layout.apply` (which recreates panes).
