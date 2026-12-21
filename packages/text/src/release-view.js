import {EditorState,NodeSelection} from 'prosemirror-state'
import {history} from 'prosemirror-history'
import {schema} from './document.js'

// The history plugin array and the last text-boundary check are module
// caches. Replace both references with a host-free state. A node selection
// outside text blocks returns before ProseMirror needs any DOM selection.
const rule=schema.node('rule')
const doc=schema.node('doc',null,rule)
const empty=EditorState.create({doc,selection:NodeSelection.create(doc,0),plugins:[history()]})

export function releaseView(view){
  try{
    const inert=empty.apply(empty.tr.insert(0,rule))
    view.endOfTextblock('right',inert)
  }finally{
    if(!view.isDestroyed)view.destroy()
  }
}
