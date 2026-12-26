# QuillenFlow integration · 1.0.1

Use the React editor to author a graph. Use the runtime to decide which choices are available and apply them. The host renders the player, persists edits and progress, and supplies media.

[Install and run the examples](../packages/flow/README.md) · [Editor source example](../examples/flow.tsx) · [Playground](https://quillenlabs.com/play/quillenflow/) · [npm](https://www.npmjs.com/package/@quillen-labs/flow) · [Changes](../packages/flow/CHANGELOG.md)

## Choose what to store

| Purpose | Produce | Reopen |
| --- | --- | --- |
| Continue editing a diagram or scenario | `serialize(graph)` returns graph v2 JSON for a v2 project | `openProject(text)` |
| Distribute a playable scenario | `JSON.stringify(exportRuntime(graph))` | `createRuntime(JSON.parse(text))` |
| Resume one reader's progress | `JSON.stringify(game.save())` | `game.restore(JSON.parse(text))` on the same project ID and revision |
| Share an image of the canvas | `await ref.current.exportImage('png')` or `'svg'` after mounting | Display or download the blob |

Keep the editable project. The runtime program omits positions, presentation settings, tests and embedded clips. A progress file records execution state and history. Neither file can reconstruct the editor document. Version 1.0.1 uses the same graph v2, runtime v1 and progress formats as 1.0.0.

## Mount and edit

Run `npm i @quillen-labs/flow` in a React 19 application with React DOM 19. The other peers are `react-icons@^5.0.0` and `html-to-image@^1.11.13`. Use a secure browser context, a client-side entry point and an ESM bundler with CSS support. Import `@quillen-labs/flow/style.css` once. The `/themes` alias resolves to the same compiled file.

The [React example](../examples/flow.tsx) mounts into `<div id="editor" style="height:420px"></div>`. Double-click the Ferry label to edit it. Press Enter to commit. Drag between ports to connect two blocks. Alternatively, tab to a port and press Enter on each endpoint. Call `root.unmount()` when removing the editor.

### [Editor props and ref](../packages/flow/index.d.ts)

| Prop | Behavior |
| --- | --- |
| `value`, `onChange` | Controlled editing. Accept a change synchronously and pass the new graph back as `value`. Return `false` to reject it. |
| `initial`, `onChange` | Seed internal state once. Use a new React key when replacing the document. |
| `readOnly`, `onError` | Omitting `onChange` or setting `readOnly` locks edits. Use `onError` to surface rejected changes. Validate imports before mounting. |
| `embedded`, `bare`, `dark` | Use compact controls, supply your own toolbar, or enable the dark theme. |
| `presentation` | `auto` follows the graph kind. `flowchart` displays story nodes as symbols while retaining the scenario. |
| `selection`, `onSelection` | Coordinate arrays of node and edge IDs with an inspector. |
| `grid`, `overview`, `defaultViewport`, `onViewChange` | Configure snapping, the minimap and camera state. Viewports contain `x`, `y` and `zoom`. |
| `scopedKeys`, `onConnectEdge` | Let the host handle deletion or receive a proposed edge for its own connection workflow. |

Create a React ref with `useRef<FlowHandle>(null)` and pass it as `ref`. Import the type from `@quillen-labs/flow`. After mount, use `add`, `rename`, `connect`, `select` and `focus` to implement commands. Use `fit`, `zoomIn`, `zoomOut` and `resetZoom` for navigation.

For an immediate save during a gesture or scoped label edit, call `flush()` before writing. It returns the current graph and can throw if the host rejects the draft. Keep listening for changes because Escape can revert a flushed label. The [Save and Reopen example](../packages/flow/README.md#save-and-reopen-a-diagram) uses explicit buttons after committing edits.

```ts
import type { FlowHandle } from '@quillen-labs/flow'
import { readGraph } from '@quillen-labs/flow/core'
import { openProject, serialize } from '@quillen-labs/flow/serialization'

export function saveDraft(editor: FlowHandle, key: string) {
  const current = readGraph(editor.flush())
  localStorage.setItem(key, serialize(current))
}

export function reopenDraft(key: string) {
  const text = localStorage.getItem(key)
  return text === null ? null : openProject(text)
}
```

Catch storage and import errors in the host. Keep the current graph until the replacement validates. Scope keys by project and user. For larger projects choose storage with sufficient capacity. When a new published scenario changes gameplay, advance its revision and keep the previous program available for existing saves.

## Play a runtime program

The [two-ending example](../packages/flow/README.md#run-a-choice-without-mounting-react) creates an entry, a choice and two endings. Run `diagnose(graph)` before exporting. Address errors such as a missing entry or an ending with outgoing edges. `exportRuntime(graph)` expands chapter calls and produces a portable program.

A player can load just the [runtime entry](../packages/flow/runtime.d.ts). It has no React or CSS imports. This example takes the program from the two-ending story, pauses at the choice, saves it, then reopens progress in another runtime instance.

```ts
import { createRuntime, type Program } from '@quillen-labs/flow/runtime'

export function resumeAtPier(program: Program) {
  const game = createRuntime(program)
  const progress = JSON.stringify(game.save())
  const resumed = createRuntime(program)
  const turn = resumed.restore(JSON.parse(progress))
  const sail = turn.choices.find(edge => edge.id === 'sail')
  if (!sail) throw new Error('Sail is unavailable')
  return resumed.choose(sail.id).node.data.label // Lighthouse
}
```

- Render `snapshot().node` and a button per available edge in `choices`. Pass the edge ID to `choose`. The returned turn includes `variables`, `history`, `paused` and `ended`.
- `back()` rewinds past automatic steps. `back(true)` rewinds one transition. `restart()` returns to initial state. `pause()`, `step()`, `resume()` and `seek(index)` support a debugger.
- Conditions read the current state before exit effects run. Declare variables and nonnegative integer inventory on the scenario. A fallback edge applies when no regular condition matches.
- Use `exploreScenario` to check paths. The default limits are 5,000 states, depth 256 and 50,000 transitions. If `complete` is false, inspect `limits` before drawing conclusions about unreachable endings.

## Media belongs to the host

A scenario node can name a cue in `node.data.cue`. The project maps that key to a relative file name in `resources`, for example `{ "bell": "sounds/bell.ogg" }`. Runtime export carries these references. Your host supplies the actual files and decides how to present them.

After each choice, back step or restart, read the current node from `runtime.snapshot()`. Stop the previous clip. Resolve the new cue against your project's approved media files. Use an exact lookup in a host-managed file map. Never pass an imported path directly to a network request. Keep the story playable when the cue is missing.

An accepted file type does not guarantee playback. Codec and autoplay support vary by browser and device. Provide text or a still image when decoding fails and a play control when playback needs a user gesture.

The [serialization entry](../packages/flow/serialization.d.ts) exposes `mediaOf`, `mediaTypes` and `mediaLimit`. Editable projects allow up to 2 MiB per embedded clip and 4 MiB total. Relative names can include subdirectories. Absolute paths, URL schemes and parent-directory segments are rejected.

## Other entry points

All paths below follow `@quillen-labs/flow`. The root and `/editor` expose the same React editor.

| Entry | Use |
| --- | --- |
| [`/core`](../packages/flow/core.d.ts) | Create projects and nodes, validate geometry and connections with `readGraph`, or manage edit history. |
| [`/serialization`](../packages/flow/serialization.d.ts) | Open editable projects. For diagram-only fields, use `readDiagram` and `writeDiagram` to preserve string or object storage. |
| [`/legacy`](../packages/flow/legacy.d.ts) | Inspect a six-shape document before editing. Keep the original and pass it with the edited graph to `exportLegacyDiagram`. Preserve unsupported originals. |
| [`/scenario`](../packages/flow/Scenario.d.ts) | Add React authoring fields for variables, rules and scene details. Use `/runtime` for playback. |
| [`/layout`](../packages/flow/layout.d.ts) and [`/routing`](../packages/flow/routing.d.ts) | Arrange blocks and route connectors. Check the returned graph before accepting a layout. |
| [`/worker`](../packages/flow/layout.worker.d.ts) | Load as a module worker. Post `{ graph, options }`. Handle a reply containing `graph` or `error`. Terminate the worker when done. |
| [`/extensions`](../packages/flow/extensions.d.ts) | Inspect the shape catalogue or register trusted host components, commands and comparison rules. |

## Limits and support

Graph JSON text is limited to 32 MiB. Check file size before reading. Image export checks the padded area against 80 million pixels and caps PNG density. SVG includes HTML content. Use a compatible viewer and trusted renderers.

For an upgrade, run `npm i @quillen-labs/flow@latest` and review the lockfile. See [setup troubleshooting](../packages/flow/README.md#troubleshooting). [Report issues](https://github.com/quillen-labs/engines/issues) with a minimal synthetic example. Use [private reporting](https://github.com/quillen-labs/engines/security/advisories/new) for security issues.

[MIT](../packages/flow/LICENSE) · Copyright (c) 2026 Quillen Labs. Retain the license and applicable [third-party notices](../packages/flow/THIRD-PARTY-NOTICES.txt) with redistributed software. A visible credit is optional.
