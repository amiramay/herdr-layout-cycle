# Runtime flow

Step-by-step trace of a single `prefix+space` / `prefix+shift+space` invocation.
For the static structure this trace runs through — which files exist, which
are vendored, and how they depend on each other — see the Architecture
section in `README.md`.

```mermaid
flowchart TD
    key["prefix+space / prefix+shift+space"] --> server["herdr server\nresolves plugin_action, spawns\nnode cycle.mjs --dir 1|-1"]
    server --> main["cycle.mjs main()"]

    main --> layout["herdr('pane','layout','--pane', HERDR_PANE_ID)\n-> tab_id, focused_pane_id, panes, zoomed"]

    layout --> single{"panes.length <= 1?"}
    single -- yes --> noop["no-op, exit 0\n(state untouched)"]

    single -- no --> resolve["mainPane = layout.focused_pane_id\nothers = readingOrder(panes) minus mainPane"]

    resolve --> readState["readStateRaw(cycle-state.json)\n-> parseCycleState(raw, tab_id)\n-> index"]
    readState --> next["nextIndex(index, dir)\n-> next preset index"]

    next --> build["TEMPLATES[next].build(mainPane, others)\n-> tree (layouts.mjs)"]

    build --> apply["applyTreeInPlace(tree)  [herdr.mjs]"]
    apply --> unzoom{"tab zoomed?"}
    unzoom -- yes --> off["pane zoom --off"] --> plan
    unzoom -- no --> plan["planInPlace(tree, tab)\npark others in scratch tab,\nreplay into original tab"]
    plan --> moves["herdr pane move ... (one per pane)"]
    moves --> focus["herdr tab focus <tab>"]

    focus --> write["writeState(file, tab_id, next)\nmerge into cycle-state.json"]
    write --> done["tab id, pane ids, processes\nall unchanged — only arrangement moved"]
```

`readingOrder`, `nextIndex`, and `parseCycleState` (`cycle.mjs`) are pure and
unit tested. `applyTreeInPlace`, `planInPlace`, and the pane-move planning
(`herdr.mjs`) are vendored from `herdr-layout-tools`, unchanged. `TEMPLATES`
and the tree builders (`layouts.mjs`, `reshape.mjs`) are also vendored.
