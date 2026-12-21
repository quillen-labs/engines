# QuillenText

Build a rich document editor or a plain text field with controls chosen by the host.

[Playground](https://quillenlabs.com/play/quillentext/) · [API](https://github.com/quillen-labs/engines/blob/text-v1.0.0/docs/text.md) · [Report a bug](https://github.com/quillen-labs/engines/issues)

## Install

```sh
npm install @quillen-labs/text@1.0.0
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

## Save and share

Keep the entire `getDocument()` snapshot for rich drafts with footnotes. Use `setDocument(snapshot)` to reopen them. Use `exportHTML(snapshot, editor.getConfig())` to share a reading copy. HTML and plain clipboard text alone cannot restore the paired notes.

Rich paste converts supported formatting. Show warnings from `onCompatibilityIssue` for partial or blocked conversion. Undo a partial paste before retrying. For blocked input, retry with **Paste as plain text** if the clipboard includes a text version.

## React 19 fields

Use `@quillen-labs/text/react` for the rich React adapter. For standalone fields, import the separate components and their stylesheet.

```ts
import { QuillenInput, QuillenTextarea } from '@quillen-labs/text/fields'
import '@quillen-labs/text/fields.css'
```

## Compatibility

Use mode plain with a string value for unformatted content. Inspect imported HTML with inspectHTML before replacing stored drafts. Preserve the original on blocked or lossy conversion. Sanitize untrusted markup for its destination.

## License

MIT. Copyright (c) 2026 Quillen Labs. Keep LICENSE and the applicable third-party notices when redistributing software. A visible credit is optional. Pass attribution: false to hide it. Pass a verified HTTPS URL to link the credit. Your host controls persistence and sharing.
