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
sudo ln -sf "$(which node)" /usr/local/bin/node
```

If you use a version manager (nvm, asdf, volta), this symlink points at one
specific `node` binary — switching or removing that version later (e.g. an
nvm upgrade) breaks the symlink and cycling silently stops working again,
still with the same `os error 2`. Re-run the command above to repoint it at
whatever `which node` resolves to now.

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

This plugin's spec, tickets, TDD implementation, and architecture review were
driven by [Matt Pocock's agent skills](https://github.com/mattpocock/skills)
for Claude Code (MIT licensed).

## Architecture

`cycle.mjs` is the only file this plugin owns. Everything else under
`herdr.mjs`, `layouts.mjs`, and `reshape.mjs` is vendored from
`herdr-layout-tools` (see Credit) and must stay that way — verified
byte-identical against upstream at vendor time. `test.mjs` carries upstream's
own behavioral assertions for these files, so a *broken* copy fails loudly;
it does not check byte-identity, so a *drifted* copy (an edit that still
passes the same assertions) would not be caught automatically. Within
`cycle.mjs`, the index/state logic is pure and unit-tested; only `main` and
its helpers touch the filesystem or the herdr CLI.

```mermaid
flowchart LR
    subgraph host["herdr host (this repo doesn't own this box)"]
        keybind["config.toml keybind\nprefix+space / prefix+shift+space"]
        cli["herdr CLI\n(HERDR_BIN_PATH)"]
    end

    manifest["herdr-plugin.toml\ndeclares cycle-layout /\ncycle-layout-back"]

    subgraph owned["cycle.mjs — owned by this plugin"]
        pure["pure, unit-tested\nreadingOrder / nextIndex / parseCycleState"]
        io["I/O boundary\nmain / statePath / readStateRaw / writeState"]
    end

    subgraph vendored["herdr.mjs, reshape.mjs, layouts.mjs — vendored, byte-identical, do not edit"]
        base["herdr.mjs\nherdr() / socket()* / applyTreeInPlace() / planInPlace() / planMoves()"]
        reshape["reshape.mjs\ncomb() / grid() / mainLeft()"]
        layouts["layouts.mjs\nTEMPLATES / rects() / thumbnail()"]
    end

    state[("cycle-state.json\n{tab_id: index}\nno pane ids stored")]
    tests["test.mjs"]

    manifest -. "read at link/install time" .-> host
    keybind -- "spawns: node cycle.mjs --dir 1|-1\nenv: HERDR_PANE_ID, HERDR_PLUGIN_STATE_DIR, HERDR_BIN_PATH" --> io

    io --> pure
    io -- "TEMPLATES[i].build(...)" --> layouts
    io -- "applyTreeInPlace(), arg(), herdr()" --> base
    layouts -- "comb(), grid(), mainLeft()" --> reshape
    reshape -- "applyTreeInPlace(), arg(), herdr()" --> base
    base -- "pane layout / pane move /\npane zoom / tab focus" --> cli

    io -- "reads + writes" --> state
    tests -.-> pure
```

\* `herdr.mjs` exports a raw `socket()` helper (used by upstream's
`layout.export`) that this plugin never calls — everything here goes through
the CLI (`herdr()`), not the socket.

Note the dependency direction inside the vendored trio isn't a clean stack:
`layouts.mjs` depends on `reshape.mjs`, and `reshape.mjs` depends on
`herdr.mjs` — but `cycle.mjs` calls into both `layouts.mjs` and `herdr.mjs`
directly, skipping `reshape.mjs` (it never uses `comb`/`grid`/`mainLeft`
itself; `reshape.mjs`'s own CLI `main()` is dead weight in this repo, kept
only for vendor fidelity).

For a step-by-step trace of what a single invocation actually does at
runtime, see [`RUNTIME.md`](./RUNTIME.md).

## Development

```bash
node test.mjs
```

`cycle.mjs`, `herdr.mjs`, `layouts.mjs`, and `reshape.mjs` export pure
functions covered by `test.mjs` with no running herdr instance required.
