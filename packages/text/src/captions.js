import {DOMSerializer,Fragment} from 'prosemirror-model'

// Preserved Rich HTML captions contain only validated inline schema nodes.
// They are projected into a non-editable label, never parsed as raw HTML.
export function fillCaption(label,node,text){
  const runs=node.attrs.captionRuns
  if(!runs)label.textContent=text
  else{
    const schema=node.type.schema
    const content=Fragment.fromArray(runs.map(run=>schema.nodeFromJSON(run)))
    label.replaceChildren(DOMSerializer.fromSchema(schema).serializeFragment(content,{document:label.ownerDocument}))
  }
  return label
}
export function captionDOM(tag,node,text){
  const inert=document.createElement('template').content.ownerDocument
  return fillCaption(inert.createElement(tag),node,text)
}
