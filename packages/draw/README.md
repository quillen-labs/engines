# QuillenDraw

Embed a drawing canvas in a web app. Sketch with a mouse, pen or touch, arrange shapes and labels, then save an editable scene or share a PNG.

[Try the playground](https://quillenlabs.com/play/quillendraw/) · [npm](https://www.npmjs.com/package/@quillen-labs/draw) · [API for 1.0.1](https://github.com/quillen-labs/engines/blob/draw-v1.0.1/docs/draw.md) · [Working example](https://github.com/quillen-labs/engines/blob/draw-v1.0.1/examples/draw.ts)

## Install

```sh
npm i @quillen-labs/draw
```

QuillenDraw has no peer dependencies. Use a modern browser with Canvas 2D and Pointer Events, a secure origin (HTTPS or localhost) and an ESM bundler that handles CSS imports. No framework is required.

## Mount a drawing canvas

Give the editor a visible container with a nonzero height.

```html
<div id="editor" style="height:420px"></div>
```

Run this TypeScript on the client after the container exists. The stylesheet includes the toolbar styles and local fonts.

```ts
import { createEditor } from '@quillen-labs/draw'
import '@quillen-labs/draw/style.css'

const editor = createEditor(document.getElementById('editor')!, {
  title: 'The crossing',
  onChange(scene) { console.log(scene.elements.length) }
})
// Call editor.destroy() when the view is removed.
export { editor }
```

Draw a route with **P** for pen, add a label with **T**, then press **V** to select and move it. **Save** downloads `The crossing.qdraw`. Open the file with **Open** and move the label again. **Export PNG** creates a flat image. Keep the `.qdraw` file for future edits.

## Save, reopen and export in code

To keep a drawing editable in your app, store the string returned by `serialize()`. Pass it back as `initial` when you mount a new editor. This example uses a second, empty container so the original stays open.

```ts
import { createEditor, type Editor } from '@quillen-labs/draw'
import '@quillen-labs/draw/style.css'

export async function reopenCopy(source: Editor, mount: HTMLElement) {
  const editable = source.serialize()
  const copy = createEditor(mount, { initial: editable })
  try {
    await copy.ready
    const png = await copy.exportScene('png')
    return { editable, png }
  } finally {
    copy.destroy()
  }
}
```

Call `reopenCopy` after drawing at least one mark. Save `editable` as JSON and use the PNG `Blob` for a thumbnail or download. For an interactive copy, leave the editor mounted until the view closes. The [save and reopen guide](https://github.com/quillen-labs/engines/blob/draw-v1.0.1/docs/draw.md#save-and-reopen-a-draft) shows how to persist a draft between visits and handle failed saves.

## Capture a signature

Use a separate editor with `preset: 'signature'`. The pad exports a tightly cropped transparent PNG. Supply `onSignature` on the main editor to open your pad, `onConfirm(png)` to save the image and `onCancel` to handle closing. Return `false` on a failed save and leave the pad open for retry. See the [signature example](https://github.com/quillen-labs/engines/blob/draw-v1.0.1/examples/signature.ts).

## Upgrade

To upgrade an existing project explicitly to the latest stable release, run

```sh
npm i @quillen-labs/draw@latest
```

To install the version described here, run `npm install @quillen-labs/draw@1.0.1`. Use `--save-exact` to pin the dependency. Check the installed version with `npm ls @quillen-labs/draw` and commit the updated lockfile. [Version 1.0.1](https://github.com/quillen-labs/engines/blob/draw-v1.0.1/packages/draw/CHANGELOG.md) updates documentation only. The runtime and `.qdraw` v1 format are unchanged from 1.0.0.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Blank canvas or missing toolbar | Check the mount size and import `@quillen-labs/draw/style.css`. Mount after the browser creates the element. |
| Text looks different | Await `editor.ready`. If your site restricts fonts, allow the bundled data URLs in its font policy. |
| PNG export fails | Draw something visible first. For large scenes, try `await editor.exportScene('png', { scale: 1 })`. |
| A scene will not reopen | Keep the original file. Check its format and embedded images before replacing the current drawing. |

## Support and license

[Report a bug](https://github.com/quillen-labs/engines/issues) with the package version, browser and a small sample drawing. Use the [private reporting process](https://github.com/quillen-labs/engines/blob/draw-v1.0.1/SECURITY.md) for security issues. Leave personal signatures and private documents out of reports.

[MIT license](https://github.com/quillen-labs/engines/blob/draw-v1.0.1/packages/draw/LICENSE) · Copyright (c) 2026 Quillen Labs. Keep the license and [third-party notices](https://github.com/quillen-labs/engines/blob/draw-v1.0.1/packages/draw/THIRD-PARTY-NOTICES.txt) with redistributed copies. Visible credit is optional. Pass `attribution: false` to hide it or a verified HTTPS URL to link it.
