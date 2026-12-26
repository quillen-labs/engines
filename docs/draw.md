# QuillenDraw 1.0.1 integration guide

Embed a drawing canvas, keep a draft editable across page reloads and export the finished image. A separate signature pad can collect a transparent PNG without changing the drawing.

[Playground](https://quillenlabs.com/play/quillendraw/) · [npm](https://www.npmjs.com/package/@quillen-labs/draw) · [Runnable example](../examples/draw.ts) · [Typed interfaces](../packages/draw/src/editor.d.ts) · [Changes](../packages/draw/CHANGELOG.md)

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

Try drawing a ferry route with the pen, adding an arrow and moving it with the selection tool. Use **Save** for an editable `.qdraw` download and **Open** to restore it. **Export PNG** downloads an image of the whole drawing.

## Save and reopen a draft

Use the following module in place of the quick start. It stores one small sample sketch in the current browser tab. Keep the same editor container and add a button beside it.

```html
<button id="save" type="button">Save draft</button>
<output id="status" aria-live="polite"></output>
```

```ts
import { createEditor } from '@quillen-labs/draw'
import '@quillen-labs/draw/style.css'

const key = 'crossing.draft.v1'
const save = document.getElementById('save') as HTMLButtonElement
const status = document.getElementById('status')!
const editor = createEditor(document.getElementById('editor')!, {
  title: 'The crossing',
  initial: sessionStorage.getItem(key) ?? undefined,
  onSave(json) {
    sessionStorage.setItem(key, json)
  }
})

save.onclick = async () => {
  save.disabled = true
  try {
    await editor.flush()
    status.textContent = editor.isDirty() ? 'New edits to save' : 'Draft saved'
  } catch {
    status.textContent = 'Save failed. Keep this page open and download a copy.'
  } finally {
    save.disabled = false
  }
}
```

Draw a line, click **Save draft**, then reload the tab. Select the line and move it to confirm that the scene is editable. The toolbar's **Save** button downloads a file. The example's **Save draft** button calls `flush()` to request storage from the host.

Browser storage can be unavailable or full. This example assumes session storage is enabled and clears with the tab session. For durable storage, use a per-document key and replace the storage calls with your own read and write operations. Keep the last accepted revision if opening or saving fails.

| Method or callback | Behaviour |
| --- | --- |
| `onChange(scene)` | Receives a detached scene after an edit. Use it for UI updates. |
| `getScene()` | Returns a copy of the committed scene. Active text can still be in the input field. |
| `serialize()` or `flushSync()` | Finishes active input and returns editable JSON synchronously. The host still needs to store it. |
| `await flush()` | Queues a save of changed content through `onSave` and resolves to the JSON string. With no handler it only returns the snapshot. |
| `isDirty()` | Check again after awaiting a save. The author may have continued editing. |
| `destroy()` | Removes the editor and releases listeners. Save or confirm discard first. |

An `onSave` handler may return a promise. Returning `false`, throwing or rejecting leaves the save unaccepted. Keep the editor open for retry. Before navigation, await `editor.flush()` and check for newer edits.

### Replace an open drawing safely

`initial` and `loadScene` accept a scene object or its JSON string. A new scene starts its own history. To check a file before replacing the current work, validate it and decode its images first.

```ts
import type { Editor } from '@quillen-labs/draw'
import { limit, readScene } from '@quillen-labs/draw/core'
import { decodeImages } from '@quillen-labs/draw/export'

export async function openDrawing(editor: Editor, file: File) {
  if (file.size > limit) throw Error('Drawing exceeds 16 MiB')
  const scene = readScene(await file.text())
  await decodeImages(scene)
  editor.loadScene(scene)
  await editor.ready
}
```

Handle errors at the call site. The default `loadScene` rejects unsaved changes or a pending save. Use `{ discard: true }` only after the author agrees to lose changes. Keep the original file if its version or assets are unsupported. Native v1 limits are 16 MiB of UTF-8 JSON, 20,000 elements and 400,000 points.

## Save and export

Use the following lines in an async function with a mounted editor and a nonempty drawing.

```ts
const editable = editor.exportScene('json')
const image = await editor.exportScene('png')
```

JSON returns immediately. PNG returns a `Promise<Blob>`. Store the editable string alongside the image if the user will revise it. For a temporary image URL, call `URL.createObjectURL(image)` and revoke the URL when the image is removed or replaced.

| Task | API |
| --- | --- |
| Full drawing at the default 2× scale | `await editor.exportScene('png')` |
| Transparent PNG at 1× | `await editor.exportScene('png', { scale: 1, background: null })` |
| PNG from saved JSON without mounting an editor | `await exportPNG(editable, { scale: 1 })` |
| Dark preview with opaque paper | `await renderPreviewPNG(editable, { theme: 'dark', scale: 1 })` |

Import `exportPNG` and `renderPreviewPNG` from [`@quillen-labs/draw/export`](../packages/draw/src/renderer.d.ts). Both require a browser. Previews adapt ink, fills and labels while retaining embedded image colours. Saved PNGs use authored colours. Ordinary PNG output defaults to 24 scene units of padding. Scale must be positive and padding nonnegative. Reduce either if output exceeds 8,192 pixels per side or 24 million pixels in total.

## Signature pad

A regular editor can offer a Signature pad button through `onSignature`. The host opens a separate editor with `preset: 'signature'`. Give that pad an `onConfirm` handler to receive a transparent PNG when the user chooses **Use signature**. Without the handler, the pad offers **Export PNG**.

The pad waits for the handler. Returning `false` signals a rejected save. Preserve the ink for a retry if saving fails. Use `onCancel` for the Close button. The host owns closing the pad and destroying its editor.

Pass the callbacks through `EditorOptions`. The [signature example](../examples/signature.ts) leaves the pad open after a failed save.

```ts
import { createEditor, type EditorOptions } from '@quillen-labs/draw'

export function openPad(mount: HTMLElement, save: (png: Blob) => Promise<boolean>) {
  const close = () => pad.destroy()
  const options: EditorOptions = {
    preset: 'signature',
    onCancel: close,
    async onConfirm(png) {
      if (!(await save(png))) return false
      close()
      return true
    }
  }
  const pad = createEditor(mount, options)
  return pad
}
```

Import the stylesheet once in the application and give the pad its own visible container. The host also owns any surrounding dialog. The pad has independent undo history, transparent paper on export and six scene units of export padding. Use synthetic signatures when testing.

## Editor controls and appearance

- Set `ui: false` for custom controls or `readOnly: true` for viewing. Use `setTool('pen')` for a steady line, `setTool('brush')` for expressive ink and `setTool('text')` for editable text. Test pressure and touch on the target device.
- Use `execute(command)` for a single edit, then `undo()` or `redo()`. The [core entry](../packages/draw/src/core.d.ts) also provides scene validation, commands and history outside the editor.
- Pass `theme: 'light'` or `'dark'` and forward app changes with `setTheme`. A local `setThemeOverride` choice survives app changes. Pass `null` to follow the app again. Use `onThemeOverrideChange` to track explicit choices per drawing.
- Import `@quillen-labs/draw/style.css` for the editor. It includes Caveat, Inter and JetBrains Mono. For a renderer without editor styles, import `@quillen-labs/draw/fonts.css` instead. Await `editor.ready` before measuring text. If your site enforces a font policy, allow the embedded font data URLs.

## Upgrade and support

Run `npm i @quillen-labs/draw@latest` to upgrade explicitly. Check `npm ls @quillen-labs/draw` and the lockfile. Version 1.0.1 updates documentation only. Reopen a 1.0.0 scene, move a shape and export a PNG to check your integration.

For a blank canvas, check the container height and CSS import. For image errors, check the source file, available browser codecs and export size. See the [package guide](../packages/draw/README.md#troubleshooting) or [report a bug](https://github.com/quillen-labs/engines/issues) with a small synthetic example. Follow the [security policy](../SECURITY.md) for private reports.

[MIT license](../packages/draw/LICENSE) · Copyright (c) 2026 Quillen Labs. Retain the license and [third-party notices](../packages/draw/THIRD-PARTY-NOTICES.txt) with redistributed copies. The visible credit is optional.
