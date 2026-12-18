# QuillenText

Build a rich document editor or a plain text field with controls chosen by the host.

[Playground and documentation](https://quillenlabs.com/play/quillentext/) · [API](https://github.com/quillen-labs/engines/blob/text-v0.5.0-alpha.3/docs/text.md) · [Report a bug](https://github.com/quillen-labs/engines/issues)

## Install the preview

```sh
npm install @quillen-labs/text@0.5.0-alpha.3
```

Use a modern browser, a secure origin and an ESM bundler with CSS support. Mount on the client after the page contains `<div id="editor" style="height:420px"></div>`. The example uses TypeScript.

```ts
import { createEditor } from '@quillen-labs/text'
import '@quillen-labs/text/style.css'

const editor = createEditor(document.getElementById('editor')!, {
  mode: 'rich',
  toolbar: ['bold', 'italic', 'quote', 'undo', 'redo', 'help'],
  html: '<p>At midnight the ferry came back empty.</p>',
  onChange(value) { console.log(value.length) }
})
// Call editor.destroy() when the view is removed.
export { editor }
```

## Compatibility

Use mode plain with a string value for unformatted content. Import QuillenText from the react entry with React 19. Inspect imported HTML with inspectHTML before replacing stored drafts. Preserve the original on blocked or lossy conversion. For footnotes keep the entire getDocument() snapshot. Sanitize untrusted markup for its destination.

## License

MIT. Copyright (c) 2026 Quillen Labs. Keep LICENSE and the applicable third-party notices when redistributing software. A visible credit is optional. Pass attribution: false to hide it. Pass a verified HTTPS URL to link the credit. Your host controls persistence and sharing.
