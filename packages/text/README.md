# QuillenText

Build a browser rich text editor with a toolbar for each writing task. Use the same package for plain text and native form fields. React is optional.

[Try the playground](https://quillenlabs.com/play/quillentext/) · [API and examples for 1.0.1](https://github.com/quillen-labs/engines/blob/text-v1.0.1/docs/text.md) · [npm](https://www.npmjs.com/package/@quillen-labs/text) · [Support](https://github.com/quillen-labs/engines/issues)

## Install

```sh
npm i @quillen-labs/text
```

Use a modern browser and an ESM bundler that handles CSS imports. Mount the editor on the client after the page loads. Use HTTPS or localhost for clipboard access. Only the React components require React 19.

## Create a rich text editor

Add a container to your page.

```html
<div id="editor" style="height:420px"></div>
```

Save the following as `editor.ts` and load it from your application entry point.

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

Select **ferry** and choose **Bold**. The editor updates the paragraph and logs the length of its HTML. Choose **Undo** to reverse the edit. The example runs in memory. Your application decides when and where to save.

## Add a footnote, save and reopen

Add this code to the same module. It adds footnote and review commands and returns a snapshot as a string so you can test restoring a draft without a storage service.

```ts
import { exportHTML } from '@quillen-labs/text'

editor.setToolbar(['bold', 'italic', 'note', 'review', 'undo', 'redo'])
let saved: string | undefined

export function saveDraft() {
  const snapshot = editor.getDocument?.()
  if (!snapshot) throw new Error('A rich editor is required')
  saved = JSON.stringify(snapshot)
  return saved
}

export function reopenDraft(data = saved) {
  if (data === undefined) throw new Error('Save a draft first')
  if (!editor.setDocument) throw new Error('A rich editor is required')
  editor.setDocument(JSON.parse(data))
}

export function readingCopy() {
  const snapshot = editor.getDocument?.()
  if (!snapshot) throw new Error('A rich editor is required')
  return exportHTML(snapshot, editor.getConfig())
}
```

1. Select **ferry** within its paragraph. Choose **Footnote**, enter a note title and text, then choose **Add**.
2. Call `saveDraft()` from your app's Save handler. Make another edit.
3. In the same session, call `reopenDraft()` to replace that edit with the saved version. Open **Review and notes** to check the footnote.
4. Call `readingCopy()` to get a styled HTML document for readers.

For a draft that survives a reload, write the saved string to your application's storage. Reopen your own saved data in a rich editor with the same document settings. Keep the **entire snapshot**. HTML alone can lose separate footnote records, and reading copies omit private review text. Save pending changes before replacing a draft or calling `editor.destroy()`.

## Choose a field

| Task | Entry point | Stylesheet |
| --- | --- | --- |
| Browser editor | `createEditor` from `@quillen-labs/text` | `@quillen-labs/text/style.css` |
| Rich editor in React 19 | `QuillenText` from `@quillen-labs/text/react` | `@quillen-labs/text/style.css` |
| Native React 19 form controls | `QuillenInput` and `QuillenTextarea` from `@quillen-labs/text/fields` | `@quillen-labs/text/fields.css` |

For plain writing, pass `{ mode: 'plain', value: 'First draft' }` to `createEditor`. Use `mode: 'input'` for a single line or `mode: 'textarea'` for native multiline entry. Read and restore these strings with `getValue()` and `setValue(value)`.

## React 19 fields

```ts
import { QuillenInput, QuillenTextarea } from '@quillen-labs/text/fields'
import '@quillen-labs/text/fields.css'
```

Both components accept native props, events and refs. See the [React examples](https://github.com/quillen-labs/engines/blob/text-v1.0.1/docs/text.md#react-19-fields) for the field and rich editor APIs.

## Import and paste

Run `inspectHTML(html, options)` with the destination editor's document settings before replacing a draft. Keep the original when conversion is blocked or loses information. Sanitize untrusted markup for its destination.

Rich paste converts supported formatting. Show messages from `onCompatibilityIssue`. Undo a partial paste before retrying. A blocked paste leaves the document unchanged. If plain text is available, try **Paste as plain text** with Ctrl or Cmd + Shift + V where supported.

## Upgrade

To request the latest release explicitly, run

```sh
npm i @quillen-labs/text@latest
```

To install the version used in this guide, run `npm install @quillen-labs/text@1.0.1`. Check the installed version with `npm ls @quillen-labs/text`. Version 1.0.1 updates documentation. The 1.0.0 runtime and document formats are unchanged. [Read the changelog](https://github.com/quillen-labs/engines/blob/text-v1.0.1/packages/text/CHANGELOG.md).

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The editor is missing or unstyled | Confirm the mount exists before calling `createEditor` and import the stylesheet for that entry point. |
| React reports a peer conflict | Check `npm ls react react-dom`. Use matching React 19 packages for the adapters or use the core browser API. |
| Copy all text returns `false` | Check for an empty field, a pending copy, clipboard permission and a secure origin. Call it directly from a click or key event. |
| A saved draft fails to reopen | Keep the original. Check the document format, paired records and [restore instructions](https://github.com/quillen-labs/engines/blob/text-v1.0.1/docs/text.md#paired-footnotes). |

## Support and license

[Report a bug](https://github.com/quillen-labs/engines/issues) with your package version, browser and a small synthetic example. [Report security issues privately](https://github.com/quillen-labs/engines/security/advisories/new).

[MIT License](https://github.com/quillen-labs/engines/blob/text-v1.0.1/packages/text/LICENSE). Copyright (c) 2026 Quillen Labs. Keep `LICENSE` and the applicable `THIRD-PARTY-NOTICES.txt` when redistributing the software. The visible credit in Keyboard shortcuts is optional. Set `attribution: false` to hide it or supply a trusted HTTPS URL to link it.
