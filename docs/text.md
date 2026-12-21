# QuillenText integration

Build a rich document editor or a plain text field with controls chosen by the host.

Use mode plain with a string value for unformatted content. Import QuillenText from the react entry with React 19. Inspect imported HTML with inspectHTML before replacing stored drafts. Preserve the original on blocked or lossy conversion. For footnotes keep the entire getDocument() snapshot. Sanitize untrusted markup for its destination.

[Runnable example](../examples/text.ts) · [Typed interfaces](../packages/text/src/editor.d.ts) · [Changes](../packages/text/CHANGELOG.md)

The Copy all text button is independent of the toolbar, including for single-line and read-only fields. Call `await editor.copyAllText()` in a user gesture to write the entire plain-text value. It returns true on successful clipboard write and false if copying is unavailable, blocked, already pending or empty. Password fields and `allowCopy: false` at creation suppress the control. The browser must permit clipboard writes.

Read getText() for plain content and getHTML() for formatted markup. Use setValue() for an external replacement and configure() for live settings. Await flush() before closing a field with autosave. For paired content use getDocument() and setDocument() on rich editors.
