# QuillenFlow

Build an editable diagram in **React 19** or run a branching story in a separate player. Your application owns the saved project, player interface and media files.

[Try the playground](https://quillenlabs.com/play/quillenflow/) · [npm](https://www.npmjs.com/package/@quillen-labs/flow) · [API for 1.0.1](https://github.com/quillen-labs/engines/blob/flow-v1.0.1/docs/flow.md) · [Support](https://github.com/quillen-labs/engines/issues) · [MIT license](https://github.com/quillen-labs/engines/blob/flow-v1.0.1/packages/flow/LICENSE)

## Install

```sh
npm i @quillen-labs/flow
```

Use a modern browser on HTTPS or localhost and an ESM bundler that imports CSS. The editor needs React 19 and React DOM 19. The package also declares `react-icons@^5.0.0` for controls and `html-to-image@^1.11.13` for image export. npm 7 and later install compatible peers by default. Check existing React versions before adding Flow to an older app.

For TypeScript, use TSX with the automatic React JSX runtime and matching declarations.

```sh
npm i -D @types/react@19 @types/react-dom@19
```

## Mount a diagram editor

Add `<div id="editor" style="height:420px"></div>` to the page. Run this [example](https://github.com/quillen-labs/engines/blob/flow-v1.0.1/examples/flow.tsx) on the client after that element exists. Import the compiled stylesheet once.

```tsx
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QuillenFlow } from '@quillen-labs/flow'
import { project, node } from '@quillen-labs/flow/core'
import '@quillen-labs/flow/style.css'

function Crossing() {
  const [graph, setGraph] = useState(() => {
    const start = project('diagram', 'Crossing')
    start.nodes.push(node('process', { x: 30, y: 30 }, 'Ferry'))
    return start
  })
  return <QuillenFlow value={graph} onChange={setGraph} style={{height: 420}} />
}
const root = createRoot(document.getElementById('editor')!)
root.render(<Crossing />)
export { root }
```

Double-click **Ferry**, change the label and press Enter. Drag a port onto empty space and choose a shape to add a connected block. The example keeps edits in React state. Call `root.unmount()` when removing the editor.

## Save and reopen a diagram

For a small browser draft, save this component as `SavedCrossing.tsx`. In the first example, import it with `import { SavedCrossing } from './SavedCrossing'` and replace `<Crossing />` with `<SavedCrossing />`. Keep the stylesheet import and the existing root.

```tsx
import { useState } from 'react'
import { QuillenFlow } from '@quillen-labs/flow'
import { node, project } from '@quillen-labs/flow/core'
import { openProject, serialize } from '@quillen-labs/flow/serialization'

export function SavedCrossing() {
  const [graph, setGraph] = useState(() => {
    const draft = project('diagram', 'Crossing')
    draft.nodes.push(node('process', { x: 30, y: 30 }, 'Ferry'))
    return draft
  })
  const [session, setSession] = useState(0)
  const key = 'crossing.draft'

  function reopen() {
    const saved = localStorage.getItem(key)
    if (saved === null) return
    const next = openProject(saved)
    setGraph(next)
    setSession(n => n + 1)
  }

  return (
    <>
      <button type="button" onClick={() => localStorage.setItem(key, serialize(graph))}>Save</button>
      <button type="button" onClick={reopen}>Reopen</button>
      <QuillenFlow key={session} value={graph} onChange={setGraph} style={{height: 420}} />
    </>
  )
}
```

Rename the block, press Enter, click **Save**, reload the page and click **Reopen**. The saved label and positions return. Reopening replaces unsaved changes. This example uses one browser storage key. In production, handle storage errors, validate before replacing the active graph and keep a separate key per project.

## Run a choice without mounting React

This independent example creates a four-block story. It saves the editable graph as JSON, reopens it and tries both paths. A player that already has the exported program can import just `createRuntime` from `@quillen-labs/flow/runtime`. The runtime requires no DOM or stylesheet. Package peer requirements still apply.

```ts
import { node, project } from '@quillen-labs/flow/core'
import { openProject, serialize } from '@quillen-labs/flow/serialization'
import { createRuntime, exportRuntime } from '@quillen-labs/flow/runtime'

const draft = project('scenario', 'Last ferry')
const start = node('entry', { x: 0, y: 80 }, 'Pier')
const fork = node('choice', { x: 280, y: 80 }, 'Where next?')
const light = node('ending', { x: 560, y: 0 }, 'Lighthouse')
const town = node('ending', { x: 560, y: 160 }, 'Town')
draft.nodes.push(start, fork, light, town)
draft.edges.push(
  { id: 'begin', source: start.id, target: fork.id },
  { id: 'sail', source: fork.id, target: light.id, label: 'Sail' },
  { id: 'walk', source: fork.id, target: town.id, label: 'Walk' }
)

const editable = serialize(draft) // Store this JSON for future edits.
const reopened = openProject(editable)
const program = exportRuntime(reopened)
const story = createRuntime(program)
console.log(story.snapshot().choices.map(edge => edge.label)) // Sail, Walk
console.log(story.choose('sail').node.data.label) // Lighthouse
story.back()
console.log(story.choose('walk').node.data.label) // Town
```

Keep **graph v2** for editing. Distribute **runtime v1** for playback with `JSON.stringify(program)`. It omits positions and embedded media. Save reader progress separately with `story.save()` and restore it with `story.restore(progress)` on the same project ID and revision. [See the player and storage guide](https://github.com/quillen-labs/engines/blob/flow-v1.0.1/docs/flow.md#play-a-runtime-program).

## Scenario media

The runtime carries relative file references. For example, a node with `data.cue` set to `bell` can map to `resources.bell` set to `sounds/bell.ogg`. The host supplies the file, resolves the cue against its approved assets and manages playback after each choice or back step. Keep imported paths out of direct network requests.

Browser and device codecs determine which audio and video clips play. Provide a play button when autoplay is blocked and a text fallback when media is missing or unsupported.

## Upgrade

To request the current stable release explicitly, run this in the existing application.

```sh
npm i @quillen-labs/flow@latest
```

Review the lockfile and run `npm ls @quillen-labs/flow react react-dom`. Publishing a release does not update an existing installation. [Version 1.0.1](https://github.com/quillen-labs/engines/blob/flow-v1.0.1/packages/flow/CHANGELOG.md) updates documentation only. Projects and runtime programs from 1.0.0 need no migration. To pin this exact version instead, use `npm install @quillen-labs/flow@1.0.1 --save-exact`.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| npm reports a peer conflict | Run `npm ls react react-dom`. Align both with React 19 or try an isolated React 19 app before changing an older project. |
| Blank or unstyled canvas | Check the mount element, its height and the `@quillen-labs/flow/style.css` import. The `/themes` alias provides the same CSS. |
| Edits disappear or the canvas is locked | Pass `onChange`, store the returned graph and feed it back as `value`. Check `readOnly`. |
| A story will not start | Run `diagnose(graph)` from `/runtime`. Check the entry, outgoing edges and endings. Reopen the editable file with `openProject`, and pass a parsed runtime program to `createRuntime`. |

## Support and license

[Report a bug](https://github.com/quillen-labs/engines/issues) with your package version, browser, expected result and a small synthetic example. Use [private security reporting](https://github.com/quillen-labs/engines/security/advisories/new) for confidential issues.

MIT. Copyright (c) 2026 Quillen Labs. Keep the [license](https://github.com/quillen-labs/engines/blob/flow-v1.0.1/packages/flow/LICENSE) and applicable [third-party notices](https://github.com/quillen-labs/engines/blob/flow-v1.0.1/packages/flow/THIRD-PARTY-NOTICES.txt) with redistributed software. A visible credit is optional. Pass `attribution={false}` to hide the toolbar credit or an HTTPS URL to link it.
