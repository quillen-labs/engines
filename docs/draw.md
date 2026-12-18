# QuillenDraw integration

Add a sketch canvas to a page. Keep the scene as editable JSON or download a PNG.

Use the core entry for scene validation, commands and undo history. Use the export entry for PNG rendering. The editable .qdraw format is version 1. Keep original files when opening newer scenes. Test pressure and touch on the target device.

[Runnable example](../examples/draw.ts) · [Typed interfaces](../packages/draw/src/editor.d.ts) · [Changes](../packages/draw/CHANGELOG.md)

Pass initial to reopen an editable scene and onSave to receive serialized content. Use execute to apply one command, then undo or redo it. Await flush() before navigating. exportScene("png") returns a Blob. exportScene("json") returns the editable string.
