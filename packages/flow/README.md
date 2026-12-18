# QuillenFlow

Create editable diagrams and run branching scenarios. The editor uses React 19. The runtime can be imported separately.

[Playground and documentation](https://quillenlabs.com/play/quillenflow/) · [API](https://github.com/quillen-labs/engines/blob/flow-v0.4.0-rc.2/docs/flow.md) · [Report a bug](https://github.com/quillen-labs/engines/issues)

## Install the preview

```sh
npm install @quillen-labs/flow@0.4.0-rc.2 react@19 react-dom@19 @xyflow/react@12.10.2 html-to-image@1.11.13 react-icons@5.5.0
```

Use a modern browser, a secure origin and an ESM bundler with CSS support. Mount on the client after the page contains `<div id="editor" style="height:420px"></div>`. Use TSX with the automatic React runtime. Install @types/react and @types/react-dom for TypeScript.

```tsx
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { QuillenFlow } from '@quillen-labs/flow'
import { project, node } from '@quillen-labs/flow/core'
import '@quillen-labs/flow/style.css'

function Crossing() {
  const [graph, setGraph] = useState(() => {
    const start = project('diagram', 'Crossing')
    start.nodes.push(node('process', { x: 30, y: 30 }, 'Ferry'))
    return start
  })
  return <QuillenFlow value={graph} onChange={setGraph} style={{height: 420}} />
}
const root = createRoot(document.getElementById('editor')!)
root.render(<Crossing />)
export { root }
```

## Compatibility

Import /style.css once. It includes the canvas theme and React Flow base CSS. The /themes alias supplies the same file. Editor and scenario components ship as JavaScript. Use /serialization to open editable graph v2 files and /runtime to run runtime v1. Runtime exports cannot replace editable projects. The /worker entry is an ES module worker. Media support depends on browser codecs.

## License

MIT. Copyright (c) 2026 Quillen Labs. Keep LICENSE and the applicable third-party notices when redistributing software. A visible credit is optional. Use the attribution={false} prop to hide it. Pass a verified HTTPS URL to link the credit. Your host controls persistence and sharing.
