# QuillenDraw

Add a sketch canvas to a page. Keep the scene as editable JSON or download a PNG.

[Playground](https://quillenlabs.com/play/quillendraw/) · [API](https://github.com/quillen-labs/engines/blob/draw-v1.0.0/docs/draw.md) · [Report a bug](https://github.com/quillen-labs/engines/issues)

## Install

```sh
npm install @quillen-labs/draw@1.0.0
```

Use a modern browser, a secure origin and an ESM bundler with CSS support. Mount on the client after the page contains `<div id="editor" style="height:420px"></div>`. The example uses TypeScript.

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

## Export and sign

`editor.exportScene('json')` returns the editable string. PNG export returns a `Promise<Blob>`. Use `const image = await editor.exportScene('png')` in an async function.

Pass `onSignature` to let a regular editor open your signature pad. Mount the pad with `preset: 'signature'`, `onCancel` and `onConfirm(png)`. Save the transparent PNG blob before closing the pad. Return `false` on a rejected save so the user can retry. The host manages the pad's lifetime. See the [signature example](https://github.com/quillen-labs/engines/blob/draw-v1.0.0/examples/signature.ts).

## Compatibility

Use the core entry for scene validation, commands and undo history. Use the export entry for PNG rendering. The editable .qdraw format is version 1. Keep original files when opening newer scenes. Test pressure and touch on the target device.

## License

MIT. Copyright (c) 2026 Quillen Labs. Keep LICENSE and the applicable third-party notices when redistributing software. A visible credit is optional. Pass attribution: false to hide it. Pass a verified HTTPS URL to link the credit. Your host controls persistence and sharing.
