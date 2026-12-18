# QuillenFlow integration

Create editable diagrams and run branching scenarios. The editor uses React 19. The runtime can be imported separately.

Import /style.css once. It includes the canvas theme and React Flow base CSS. The /themes alias supplies the same file. Editor and scenario components ship as JavaScript. Use /serialization to open editable graph v2 files and /runtime to run runtime v1. Runtime exports cannot replace editable projects. The /worker entry is an ES module worker. Media support depends on browser codecs.

[Runnable example](../examples/flow.tsx) · [Typed interfaces](../packages/flow/index.d.ts) · [Changes](../packages/flow/CHANGELOG.md)

Pass value and onChange together for editing. Omitting onChange locks the canvas. Use readGraph to validate input and serialize to save. Keep the returned snapshot from createRuntime().save() with the matching project revision. Use choose(edgeId), back() and restart() on the runtime. Unmount the React root when finished.
