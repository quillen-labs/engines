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
