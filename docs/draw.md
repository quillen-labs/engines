# QuillenDraw integration

Add a sketch canvas to a page. Keep the scene as editable JSON or download a PNG.

Use the core entry for scene validation, commands and undo history. Use the export entry for PNG rendering. The editable .qdraw format is version 1. Keep original files when opening newer scenes. Test pressure and touch on the target device.

[Runnable example](../examples/draw.ts) · [Typed interfaces](../packages/draw/src/editor.d.ts) · [Changes](../packages/draw/CHANGELOG.md)

## Save and export

Use `initial` to reopen an editable scene and `onSave` to receive serialized content. Use `execute` to apply one command, then undo or redo it. Await `editor.flush()` before navigating.

`exportScene('json')` returns the editable string immediately. PNG export returns a `Promise<Blob>`. Wait for it before uploading the image or creating an object URL.

```ts
const editable = editor.exportScene('json')
const image = await editor.exportScene('png')
```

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
