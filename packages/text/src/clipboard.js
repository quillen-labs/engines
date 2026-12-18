import {Slice} from 'prosemirror-model'
import {CellSelection,deleteCellSelection,handlePaste,isInTable} from 'prosemirror-tables'
import {readFragment,writeCK} from './compat.js'
import {schema} from './document.js'
import {commit} from './ui.js'

export function compatibleClipboard(options,report){
  // A marker ID only identifies a record within one document. Never put
  // record contents on the clipboard or resolve foreign IDs against local notes.
  const sourceType='application/x-quillentext-document'
  let source
  function reset(){source=undefined}
  function copy(view,event){
    const sel=view.state.selection
    if(sel.empty||!event.clipboardData)return false
    const slice=sel.content(),n=schema.nodes
    let content=slice.content
    if(content.firstChild?.type===n.table_row)content=n.table.create(null,content)
    const doc=n.doc.create(null,content)
    const html=writeCK(doc)
    event.clipboardData.setData('text/html',html)
    event.clipboardData.setData('text/plain',doc.textBetween(0,doc.content.size,'\n','\n'))
    if(view.state.doc.attrs.footnotes&&html.includes('data-dv-footnote=')){
      source??=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
      event.clipboardData.setData(sourceType,source)
    }
    event.preventDefault()
    if(event.type==='cut'&&view.editable){
      if(sel instanceof CellSelection)deleteCellSelection(view.state,tr=>commit(view,tr))
      else commit(view,view.state.tr.deleteSelection())
    }
    return true
  }
  let plain=false
  const handlers={
    keydown(_,e){plain=e.shiftKey&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v';return false},
    keyup(){plain=false;return false},
    copy,cut:copy,
    drop(view,e){
      if(view.dragging)return false
      e.preventDefault()
      report('drop','Use Paste to check external content before inserting it.')
      return true
    },
    paste(view,e){
      e.preventDefault()
      if(!view.editable||!e.clipboardData)return true
      const html=!plain&&e.clipboardData.getData('text/html')
      const text=e.clipboardData.getData('text/plain')
      plain=false
      if(!html&&!text)return true
      try{
        let doc
        if(html){
          const fragment=html.replace(/^\s*<html[^>]*>\s*<body[^>]*>\s*<!--StartFragment-->/i,'')
            .replace(/<!--EndFragment-->\s*<\/body>\s*<\/html>\s*$/i,'')
          const local=source&&e.clipboardData.getData(sourceType)===source
          const footnotes=local?view.state.doc.attrs.footnotes:undefined
          doc=readFragment(fragment,{...options,footnotes}).doc
        }else{
          const lines=text.replace(/\r\n?/g,'\n').split('\n')
          const p=s=>schema.node('paragraph',null,s?schema.text(s):null)
          if(isInTable(view.state)&&text.includes('\t')){
            const rows=lines.map(s=>s.split('\t')),width=Math.max(...rows.map(r=>r.length))
            if(width>100||rows.length>1000)throw Error()
            doc=schema.node('doc',null,schema.node('table',null,rows.map(row=>
              schema.node('table_row',null,Array.from({length:width},(_,i)=>schema.node('table_cell',null,p(row[i])))))))
          }else doc=schema.node('doc',null,lines.map(p))
        }
        // Pasted items are new identities even when pasted before the source.
        let tr=view.state.tr
        const data=doc.toJSON()
        function clearIds(node){
          if(node.type==='list_item')delete node.attrs
          node.content?.forEach(clearIds)
        }
        clearIds(data)
        doc=schema.nodeFromJSON(data)
        const lines=doc.content.content.every(child=>child.type.name==='paragraph')
        const slice=new Slice(doc.content,lines?1:0,lines?1:0)
        if(handlePaste(view,e,slice))return true
        commit(view,tr.replaceSelection(slice))
      }catch(err){
        report(err.report?.limitations?.[0]||'clipboard','Paste blocked. Use Paste as plain text to discard formatting.')
      }
      return true
    },
  }
  return {handlers,reset}
}
