# QuillenFlow changes

## 1.0.1

**Documentation only.** The editor, runtime, peer requirements and file formats are unchanged from 1.0.0. No project conversion or progress reset is required.

- Added the short install command, explicit `@latest` upgrade and React 19 peer troubleshooting.
- Expanded the [integration guide](https://github.com/quillen-labs/engines/blob/flow-v1.0.1/docs/flow.md) with a React editor, draft storage, a choice with two endings and a player that restores progress.
- Clarified which files retain editable content and how hosts resolve media cues and handle unavailable clips.

## 1.0.0

First stable release. The React editor and standalone runtime share a graph model. Keep editable graph v2 files for editing and runtime v1 files for playback.

## 1.0.0-rc.1

Import size and image export limits protect browser memory. Use relative media references.

Native React and SVG diagram editing, routing, scene choices and player controls.

## 0.4.0-rc.3 · Preview

Include the complete native canvas stylesheet in the compiled entry.

## 0.4.0-rc.2 · Preview

Precompiled React editor, CSS, layout, routing, chapter-aware scenario runtime and project serialization.

Includes TypeScript declarations and optional studio credit. Pin this preview to an exact version while evaluating it.
