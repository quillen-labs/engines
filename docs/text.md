# QuillenText integration

Build a rich document editor or a plain text field with controls chosen by the host.

Use `mode: 'plain'` with a string value for unformatted content. For rich editing in React 19, import `QuillenText` from `@quillen-labs/text/react` and include `@quillen-labs/text/style.css`.

[Runnable example](../examples/text.ts) · [Typed interfaces](../packages/text/src/editor.d.ts) · [Changes](../packages/text/CHANGELOG.md)

The Copy all text button is independent of the toolbar, including for single-line and read-only fields. Call `await editor.copyAllText()` in a user gesture to write the entire plain-text value. It returns true on successful clipboard write and false if copying is unavailable, blocked, already pending or empty. Password fields and `allowCopy: false` at creation suppress the control. The browser must permit clipboard writes.

## React 19 fields

For a single line or a plain multiline field, use the separate fields entry and stylesheet. Both components accept native field props.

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

## Save a draft and share a reading copy

Read `getText()` for plain content and `getHTML()` for formatted markup. Save the **entire** rich editor snapshot from `getDocument()`, including its footnote records, and restore it with `setDocument(snapshot)`. Save changes through `onDocumentChange` when you need both parts. Await `flush()` before closing an autosaved field.

Use `exportHTML(snapshot, editor.getConfig())` from `@quillen-labs/text` for a reading copy. It can render footnotes for readers. Keep the original snapshot to edit them again. Plain text, clipboard content and HTML alone do not preserve the paired records.

## Import and paste

Inspect imported HTML with `inspectHTML` before replacing a stored draft. Preserve the original on blocked or lossy conversion. Sanitize untrusted markup for its destination.

Rich paste converts supported formatting. Show messages from `onCompatibilityIssue` so users can distinguish a partial conversion from a rejected insertion. For partial conversion, undo before retrying. For blocked input, the editor skips insertion. When the clipboard provides plain text, retry with **Paste as plain text** (Ctrl or Cmd + Shift + V where supported) to discard formatting.
