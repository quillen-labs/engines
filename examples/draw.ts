import { createEditor } from '@quillen-labs/draw'
import '@quillen-labs/draw/style.css'

const editor = createEditor(document.getElementById('editor')!, {
  title: 'The crossing',
  onChange(scene) { console.log(scene.elements.length) }
})
// Call editor.destroy() when the view is removed.
export { editor }
