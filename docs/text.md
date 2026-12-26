# QuillenText API · 1.0.1

[Playground](https://quillenlabs.com/play/quillentext/) · [npm](https://www.npmjs.com/package/@quillen-labs/text) · [Quick start](../packages/text/README.md) · [Runnable example](../examples/text.ts) · [Typed interfaces](../packages/text/src/editor.d.ts) · [Changes](../packages/text/CHANGELOG.md)

## Choose an editor

```sh
npm i @quillen-labs/text
```

Use a modern browser with a DOM, a secure origin for clipboard access and an ESM bundler that processes CSS. Mount only on the client. The core editor works without React. Use React 19 for the optional components.

| `createEditor` mode | Initial content | What to save |
| --- | --- | --- |
| `'rich'` (default) | `html` or `value` containing a supported HTML fragment | The complete `getDocument()` snapshot |
| `'plain'` | A string in `value` | `getValue()`, including line breaks |
| `'input'` | A single line in `value` | `getValue()` |
| `'textarea'` | A multiline string in `value` | `getValue()` |

Pass one initial value. If both are supplied in rich mode, `value` takes precedence. Only rich mode accepts `html`. The native modes use browser controls. Use the separate fields entry for lightweight native React controls.

## Mount and configure

Create a `<div id="editor"></div>` before loading this module. The host owns the editor instance. Retain it across edits.

```ts
import { createEditor } from '@quillen-labs/text'
import '@quillen-labs/text/style.css'

const editor = createEditor(document.getElementById('editor')!, {
  label: 'Chapter draft',
  mode: 'rich',
  html: '<p>At midnight the ferry came back empty.</p>',
  toolbar: ['bold', 'italic', '|', 'note', 'review', '|', 'undo', 'redo'],
  onCompatibilityIssue({ message }: { message: string }) {
    console.warn(message)
  }
})
```

Select **ferry**, choose **Footnote**, enter **Night crossing** as the title and add a short note. Choose **Add**. Click the marked text or choose **Review and notes** to find it again. A new footnote needs a nonempty selection within one paragraph. If the selection overlaps another review mark, open the existing review first.

| API | Behavior |
| --- | --- |
| `setToolbar(items)` | Set a profile such as `'compact'` or a list of tool IDs. Use `'|'` to group controls. |
| `configure(patch)` | Change supported live options such as `readOnly`, `disabled`, `theme`, `panels` or `layout`. Remount to change mode or document format. |
| `getConfig()` | Read presentation and document settings for the current editor. Save content separately. |
| `focus()` | Focus the writing surface. |
| `destroy()` | Release the editor when its host is removed. Finish saves before teardown. |

For a full writing toolbar use `toolbar: 'standard'`. Toolbars start at the top and are sticky by default. Choose `toolbarPosition: 'left'` or `'right'` for a sticky side toolbox. A narrow editor can fall back to the top. Set `toolbarSettings: false` to keep placement under host control. Hiding a toolbar button can leave a command available through a shortcut. Use `features` to disable individual commands. For example, `editor.configure({ features: { bold: false } })` disables bold.

## Save, close and reopen

The following continues the chapter example. Run it from a **Save and reopen** action after adding the note. It serializes the editable draft, mounts a fresh editor with the same profile and restores the snapshot. The string stays in memory for this demonstration.

```ts
import { exportHTML } from '@quillen-labs/text'

function saveAndReopen() {
  const snapshot = editor.getDocument?.()
  if (!snapshot) throw new Error('Expected a rich document')
  const saved = JSON.stringify(snapshot)
  const readingHTML = exportHTML(snapshot, editor.getConfig())
  const mount = document.getElementById('editor')!
  editor.destroy()

  const reopened = createEditor(mount, {
    mode: 'rich',
    label: 'Chapter draft',
    toolbar: ['bold', 'italic', '|', 'note', 'review', '|', 'undo', 'redo']
  })
  if (!reopened.setDocument) throw new Error('Expected a rich editor')
  reopened.setDocument(JSON.parse(saved))
  return { reopened, saved, readingHTML }
}
```

Call `saveAndReopen()` once. Keep the returned `reopened` instance for subsequent edits and call `reopened.destroy()` when finished. Open **Review and notes** and confirm the title and selected word survived.

For durable storage, persist `saved` with its format settings and wait for confirmation **before** destroying the old editor. On failure keep the current editor and last good revision available for retry. Store embedded asset references with the resources your application manages.

- `onChange(value)` reports HTML in rich mode and a string in the other modes. `onDocumentChange(snapshot)` supplies the complete rich document, including paired records when enabled.
- `getText()` extracts plain text. `getHTML()` returns the editor's markup. `getValue()` returns the mode's string representation. Use `setValue(value)` for external string replacement, never to echo each keystroke.
- `getDocument()` and `setDocument(snapshot)` are rich-only. TypeScript exposes them as optional on the shared editor interface. A replacement can reset undo history.
- Rich editors can accept `autosave: { save, delay, onStatus }` at creation. The host's `save(snapshot, { signal, revision })` must reject on failure. The default delay is 750 ms. Await `editor.flush()` and handle rejection before switching documents or closing. Without configured autosave, `flush()` performs no storage operation.

### Paired footnotes

The default native document format carries its annotations in the fragment. Use the following settings only for integrations storing references in rich HTML and the corresponding note records separately.

```ts
import type { EditorOptions } from '@quillen-labs/text'

const paired: EditorOptions = {
  mode: 'rich',
  compatibility: { format: 'rich-html', unsupported: 'reject' },
  footnotes: { version: 1, items: [] },
  toolbar: ['bold', 'italic', 'note', 'review', 'undo', 'redo']
}
```

Use `createEditor(mount, paired)` for a new paired draft. To reopen one, create the same kind of editor and call `setDocument(snapshot)` with the original `html` and `footnotes` together. Keep the collection even when empty. Remount when switching between paired and unpaired documents. HTML alone, copied text and reading copies cannot restore the separate records.

### Reading copies

`exportHTML(snapshot, editor.getConfig())` produces a styled HTML document with readable footnotes. The output omits private review text, including pending replacements. Preserve the editable snapshot for later revisions. Use only trusted host font rules for the optional third argument. HTTPS media references can remain in the output, so playback may require network access.

## Import and paste

Call `inspectHTML(fragment, options)` before replacing stored material. Pass the same compatibility profile and, for paired documents, the matching footnote records. Provide an HTML fragment rather than a complete HTML page.

| Report status | Host action |
| --- | --- |
| `editable` | Open the supported fragment. |
| `normalized` | Review `normalizations` and compare the result before overwriting the source. |
| `preserved` | Review `limitations` for retained content with editing restrictions. Keep the original. |
| `blocked` | Leave the source untouched. Explain the limitation and let the user choose a different import. |

Rich paste converts supported formatting. Show `onCompatibilityIssue` messages in the host UI. Undo a partial conversion before retrying. A blocked paste leaves the draft unchanged. If the clipboard contains text, try **Paste as plain text** with Ctrl or Cmd + Shift + V where supported. Copying a selection omits private review records. Validate imported data and sanitize untrusted markup for its destination.

## Plain text and clipboard

For a plain writing surface, use `createEditor(mount, { mode: 'plain', value: 'First draft', toolbar: 'plain' })`. For a native input use `createEditor(mount, { mode: 'input', label: 'Title' })`. Include `@quillen-labs/text/style.css` for both.

**Copy all text** is independent of the toolbar, including for single-line and read-only fields. Call `await editor.copyAllText()` directly in a user gesture. It returns `true` after a successful clipboard write and `false` for empty, disabled, unavailable, blocked or pending copies. Password fields and `allowCopy: false` at creation suppress the control. This setting does not restrict the browser's own selection or clipboard tools.

## React 19 fields

Use the native components for form fields. They accept native field props, DOM events and forwarded refs. The fields entry does not mount the rich editor.

```tsx
import { QuillenInput, QuillenTextarea } from '@quillen-labs/text/fields'
import '@quillen-labs/text/fields.css'

export function Note() {
  return <>
    <QuillenInput aria-label="Title" />
    <QuillenTextarea aria-label="Notes" rows={6} />
  </>
}
```

Use `value` with `onChange` for a controlled field or `defaultValue` for an uncontrolled field. Set `allowCopy={false}` for a bare input or textarea without the copy wrapper. Supply `copyLabel` to localize the action. Pass `fullText` only when a textarea displays a section and copying the complete draft is intended.

## React 19 rich editor

```tsx
import { QuillenText } from '@quillen-labs/text/react'
import '@quillen-labs/text/style.css'

export function Chapter() {
  return <QuillenText
    options={{ mode: 'rich', html: '<p>Chapter one</p>', toolbar: 'compact' }}
    onDocumentChange={snapshot => console.log(snapshot.html.length)}
  />
}
```

Use `options` for the initial document and `settings` for live presentation changes. The adapter exposes the editor through a React 19 ref. Use a new React key when switching documents, after confirming the preceding save. For paired content use the snapshot callback and the editor's `setDocument` method instead of replacing just the controlled HTML string.

## Upgrade and support

Run `npm i @quillen-labs/text@latest` to request the latest release. Version 1.0.1 updates documentation for the 1.0.0 runtime. See [setup and troubleshooting](../packages/text/README.md#troubleshooting). [Report bugs](https://github.com/quillen-labs/engines/issues) with a minimal synthetic example. [Report security issues privately](https://github.com/quillen-labs/engines/security/advisories/new).

[MIT License](../packages/text/LICENSE). Copyright (c) 2026 Quillen Labs. Keep the license and [third-party notices](../packages/text/THIRD-PARTY-NOTICES.txt) with redistributed copies. The Keyboard shortcuts credit is optional. Set `attribution: false` to hide it.
