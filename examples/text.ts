import { createEditor } from '@quillen-labs/text'
import '@quillen-labs/text/style.css'

const editor = createEditor(document.getElementById('editor')!, {
  mode: 'rich',
  toolbar: ['bold', 'italic', 'quote', 'undo', 'redo', 'help'],
  html: '<p>At midnight the ferry came back empty.</p>',
  onChange(value) { console.log(value.length) }
})
// Call editor.destroy() when the view is removed.
export { editor }
