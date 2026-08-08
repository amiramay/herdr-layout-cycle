# herdr-layout-cycle

A [herdr](https://github.com/herdrdev/herdr) plugin that cycles a tab's panes
through a set of preset arrangements — tmux's `prefix+space` layout cycling,
for herdr.

Cycling happens **in place**: the tab id, every pane id, and every running
process are unchanged afterward. Only the arrangement changes.

Presets, in cycle order: `main-left`, `main-left-grid`, `main-top`, `columns`,
`rows`, `grid`. The "main" pane is always whichever pane is focused at the
moment you cycle — it is re-resolved on every invocation, not sticky.

## Install

```bash
herdr plugin install amiramay/herdr-layout-cycle
```

For local development, link a checkout instead:

```bash
herdr plugin link /path/to/herdr-layout-cycle
```

Requires herdr `0.7.5` or later.

### `node` on the herdr server's `PATH`

This plugin's actions run `node`. Herdr's plugin actions run inside the herdr
**server** process, not your interactive shell — if the server was launched
from a GUI terminal, session manager, or login item, it commonly inherits a
bare system `PATH` that excludes shims from nvm, asdf, volta, etc., even
though `node` works fine when you type it yourself.

If invoking an action fails with `No such file or directory (os error 2)`,
that's this. Fix it with either:

```bash
sudo ln -s "$(which node)" /usr/local/bin/node
```

or quit and relaunch herdr from a shell that already has `node` on `PATH`.

## Keybindings

Add to `~/.config/herdr/config.toml`:

```toml
[[keys.command]]
key = "prefix+space"
type = "plugin_action"
command = "herdr-layout-cycle.cycle-layout"
description = "cycle layout"

[[keys.command]]
key = "prefix+shift+space"
type = "plugin_action"
command = "herdr-layout-cycle.cycle-layout-back"
description = "cycle layout (back)"
```

Then reload: `herdr server reload-config`.

`prefix+space` steps forward through the presets; `prefix+shift+space` steps
backward. Both wrap around. A tab with only one pane no-ops. A zoomed tab is
unzoomed automatically before reflowing.

## Credit

The in-place reflow engine (`herdr.mjs`, `layouts.mjs`, `reshape.mjs`) is
vendored, byte-for-byte, from
[edouard-andrei/herdr-layout-tools](https://github.com/edouard-andrei/herdr-layout-tools)
by Edouard Andrei (MIT licensed — see `LICENSE`). This plugin adds the
cycle-index state and the `cycle-layout` / `cycle-layout-back` actions on top
of that engine; the tree-building, reflow, and pane-move planning logic is
unchanged from upstream.

Built in response to [herdr discussion #1359](https://github.com/herdrdev/herdr/discussions/1359).

## Development

```bash
node test.mjs
```

`cycle.mjs`, `herdr.mjs`, `layouts.mjs`, and `reshape.mjs` export pure
functions covered by `test.mjs` with no running herdr instance required.
