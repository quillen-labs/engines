# QuillenDraw changes

## 1.0.1

**Documentation only.** The editor runtime, TypeScript API and editable `.qdraw` v1 format are unchanged from 1.0.0. Existing drawings need no conversion.

- Start with a one-line install and a sized canvas, then check styles and local fonts.
- Follow the [draft workflow](https://github.com/quillen-labs/engines/blob/draw-v1.0.1/docs/draw.md#save-and-reopen-a-draft) to save editable JSON, reopen it and export a PNG. The guide distinguishes toolbar downloads from host saves and explains signature retries.
- Upgrade with `npm i @quillen-labs/draw@latest`. Reopen a sample drawing and check its PNG before updating your production lockfile.

## 1.0.0

First stable release. EditorOptions includes the signature pad callbacks onSignature, onConfirm and onCancel. Save editable scenes as .qdraw files. Keep the source if a scene or image fails validation. Use PNG for a rendered copy.

## 1.0.0-rc.1

Scene and PNG size checks run before image replacement. Keep the current scene when a file fails validation.

Variable ink, themes, local handwriting fonts, sketch previews and editable text.

## 0.4.1-preview.1 · Preview

Show a visible keyboard focus ring when entering the editor.

## 0.4.1-preview.0 · Preview

Canvas editing, pen tools, nested groups, shapes, transforms, editable scenes and PNG export.

Includes TypeScript declarations and optional studio credit. Pin this preview to an exact version while evaluating it.
