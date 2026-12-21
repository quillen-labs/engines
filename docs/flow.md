# QuillenFlow integration

Create editable diagrams and run branching scenarios. The editor uses React 19. The runtime can be imported separately.

Import /style.css once. It includes all native canvas styles. The /themes alias supplies the same file. Editor and scenario components ship as JavaScript. Use /serialization to open editable graph v2 files and /runtime to run runtime v1. Runtime exports cannot replace editable projects. The /worker entry is an ES module worker. Media support depends on browser codecs.

[Runnable example](../examples/flow.tsx) · [Typed interfaces](../packages/flow/index.d.ts) · [Changes](../packages/flow/CHANGELOG.md)

Pass value and onChange together for editing. Omitting onChange locks the canvas. Use readGraph to validate input and serialize to save. Keep the returned snapshot from createRuntime().save() with the matching project revision. Use choose(edgeId), back() and restart() on the runtime. Unmount the React root when finished.

## Media belongs to the host

A scenario node can name a cue in `node.data.cue`. The project maps that key to a relative file name in `resources`, for example `{ "bell": "sounds/bell.ogg" }`. Runtime export carries these references. Your host supplies the actual files and decides how to present them.

After each choice, back step or restart, read the current node from `runtime.snapshot()`. Stop the previous clip. Resolve the new cue against your project's approved media files. Use an exact lookup in a host-managed file map. Never pass an imported path directly to a network request. Keep the story playable when the cue is missing.

An accepted file type does not guarantee playback. Codec and autoplay support vary by browser and device. Provide text or a still image when decoding fails and a play control when playback needs a user gesture.