import {maxTableSlots} from './table-layout.js'
import {copyAction,copyOverlay} from './copy-action.js'
import {opaqueId,annotatedRanges} from './records.js'
import {Selection,TextSelection} from 'prosemirror-state'
import {imageData,validImage} from './images.js'
import {Slice} from 'prosemirror-model'
import {CellSelection,deleteCellSelection,handlePaste,isInTable} from 'prosemirror-tables'
import {readFragment} from './compat.js'
import {officeFragment} from './conversion.js'
import {schema,htmlOf} from './document.js'
import {button,commit,el} from './ui.js'

// The copy control is independent of formatting commands and editor history.
export function copyControl(root,engine,options,signal){
  const field=engine.element
  if(options.allowCopy===false||field.type==='password'){
    return {configure(){},copyAllText:async()=>false}
  }
  const action=button('Copy all text',()=>copy.copyAllText(),'copyAll')
  action.className='qt-copy'
  const status=el('span','qt-copy-status')
  status.setAttribute('role','status')
  status.setAttribute('aria-atomic','true')
  const slot=el('div','qt-copy-slot')
  slot.append(action,status)
  const toolbar=root.querySelector('.qt-tools')
  const sheet=root.querySelector('.qt-sheet')
  const anchor=toolbar||field
  const row=el('div','qt-copy-row')
  anchor.before(row)
  row.append(anchor)
  const copy=copyAction(field,action,status,()=>engine.getText(),signal)

  let overlay
  signal.addEventListener('abort',()=>overlay?.abort(),{once:true})
  function configure({disabled,toolbarVisible}){
    const disabledChanged=action.disabled!==disabled
    action.disabled=disabled
    if(disabledChanged)copy.reset()
    const parent=toolbar&&(!toolbarVisible||toolbar.hidden)?sheet:row
    if(slot.parentElement!==parent)parent.append(slot)
    const standalone=!toolbar||parent===sheet
    slot.classList.toggle('qt-copy-overlay',standalone)
    if(overlay&&(!standalone||disabledChanged)){
      overlay.abort()
      overlay=null
    }
    if(standalone&&!overlay){
      overlay=new AbortController()
      copyOverlay(parent,field,action,copy,overlay.signal)
    }
  }
  return {configure,copyAllText:copy.copyAllText}
}

export function compatibleClipboard(options,report,config){
  const sourceType='application/x-quillentext-move'
  const dragType='application/x-quillentext-drag'
  let move,timer,pending,drag,dragTimer
  function endDrag(){clearTimeout(dragTimer);drag=null}
  function clearMove(){clearTimeout(timer);move=null}
  function reset(){clearMove();pending?.abort();pending=null;endDrag()}
  function target(view,e){
    const tr=view.state.tr
    if(e.type==='drop'&&Number.isFinite(e.clientX)&&Number.isFinite(e.clientY)){
      const hit=view.posAtCoords({left:e.clientX,top:e.clientY})
      if(!hit)throw Error()
      tr.setSelection(Selection.near(tr.doc.resolve(hit.pos)))
    }
    return tr
  }
  async function insertFile(view,e,file){
    const adapter=options.imageAdapter
    const allowed=()=>view.editable&&config().features.image!==false&&config().features.paste!==false
    if(!allowed()||adapter&&!adapter.store){
      report('image','Image insertion is unavailable in this field.')
      return
    }
    pending?.abort()
    const upload=pending=new AbortController(),{signal}=upload
    const original=view.state.doc
    function current(){
      if(signal.aborted||view.isDestroyed)return false
      if(!allowed()||view.state.doc!==original){
        report('image','The draft changed. Insert the image again.')
        return false
      }
      return true
    }
    try{
      const tr=target(view,e)
      const data=await imageData(file)
      if(!current())return
      const src=adapter?await adapter.store(file,{signal}):data
      if(!current())return
      if(!validImage(src)||adapter&&!/^(dvimg:\/\/|asset:)/.test(src))throw Error()
      const node=schema.node('image',{src,alt:'',effects:{position:'block'}})
      tr.replaceSelectionWith(node,false)
      if(tr.doc.lastChild===node)tr.insert(tr.doc.content.size,schema.node('paragraph'))
      commit(view,tr)
      if(view.state.doc===original)report('image','The document rejected this image.')
    }catch{
      if(!signal.aborted)report('image','Image not inserted. Use a valid PNG, JPEG or WebP up to 5 MB and check storage access.')
    }finally{if(pending===upload)pending=null}
  }
  function copy(view,event){
    const sel=view.state.selection,data=event.clipboardData
    if(sel.empty)return false
    event.preventDefault()
    clearMove()
    if(config().disabled)return true
    if(!data){report('clipboard','Clipboard unavailable. Selection unchanged.');return true}
    const slice=sel.content(),n=schema.nodes
    let content=slice.content
    if(content.firstChild?.type===n.table_row)content=n.table.create(null,content)
    const doc=n.doc.create(null,content)
    const template=document.createElement('template')
    template.innerHTML=htmlOf(doc)
    const root=template.content
    const marked=!!root.querySelector('[data-qt-annotation],[data-qt-bookmark],[data-dv-footnote]')
    const localLinks=root.querySelectorAll('a[href^="#"]')
    for(const link of localLinks)link.replaceWith(...link.childNodes)
    const assets=root.querySelectorAll('img,[data-qt-media],[data-qt-embed]')
    for(const node of assets)node.replaceWith(node.alt||node.textContent||'')
    for(const node of root.querySelectorAll('*')){
      for(const a of [...node.attributes])if(a.name.startsWith('data-')||a.name==='id')node.removeAttribute(a.name)
      if(node.localName==='span'&&!node.attributes.length)node.replaceWith(...node.childNodes)
    }
    for(const p of root.querySelectorAll('td>p:only-child,th>p:only-child')){
      if(!p.attributes.length)p.replaceWith(...p.childNodes)
    }
    const text=doc.textBetween(0,doc.content.size,'\n','\n')
    try{
      data.setData('text/html',template.innerHTML)
      data.setData('text/plain',text)
    }catch{
      report('clipboard','Could not copy. Selection unchanged.')
      return true
    }
    if(event.type==='cut'&&view.editable){
      const privateMove=marked||assets.length>0||localLinks.length>0
      if(privateMove&&config().features.paste===false||marked&&!(sel instanceof CellSelection)&&
         annotatedRanges(view.state.doc).some(r=>r.from<sel.to&&r.to>sel.from&&(r.from<sel.from||r.to>sel.to))){
        report('clipboard','Copied visible text. Cut requires enabled paste and a complete annotation.')
        return true
      }
      try{
        if(data.getData('text/plain')?.replaceAll('\r','')!==text.replaceAll('\r','')||!data.getData('text/html'))throw Error()
      }catch{
        report('clipboard','Cut cancelled. Clipboard write could not be confirmed.')
        return true
      }
      const original=view.state.doc
      if(privateMove){
        const token=opaqueId()
        let supported=false
        try{
          data.setData(sourceType,token)
          supported=data.getData(sourceType)===token
        }catch{}
        if(!supported){
          report('clipboard','Copied visible text. Cut cancelled because this clipboard cannot preserve private marks.')
          return true
        }
        move={token,slice,text}
        timer=setTimeout(clearMove,60000)
      }
      try{
        if(sel instanceof CellSelection)deleteCellSelection(view.state,tr=>commit(view,tr))
        else commit(view,view.state.tr.deleteSelection())
      }catch(error){clearMove();throw error}
      if(view.state.doc.eq(original)){
        clearMove()
        report('clipboard','Cut cancelled. The original is unchanged.')
      }else if(move)report('move','Paste here within one minute to move marks. Other editors receive only public content. Undo restores the original.')
    }
    return true
  }
  function moveRange(view,source,at){
    if(!view.editable||config().features.paste===false||source.doc!==view.state.doc)return
    const {doc,from,to}=source
    if(!at.parent.inlineContent||at.parent.type.name==='pre'||at.pos>=from&&at.pos<=to)return
    const tr=view.state.tr.delete(from,to),pos=tr.mapping.map(at.pos)
    const content=doc.slice(from,to).content
    tr.insert(pos,content)
    if(tr.doc.slice(pos,pos+content.size).content.eq(content)){
      commit(view,tr.setSelection(TextSelection.create(tr.doc,pos,pos+content.size)))
      // Moving a focusable note removes its original DOM node. Keep Undo in this editor.
      if(!view.isDestroyed&&view.state.doc===tr.doc)view.focus()
    }
  }
  let plain=false
  const handlers={
    keydown(_,e){plain=e.shiftKey&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v';return false},
    keyup(){plain=false;return false},
    copy,cut:copy,
    dragstart(view,e){
      endDrag()
      const {doc,selection}=view.state,{from,to,$from,$to}=selection
      // Only move an exact, single-block inline range. Never send vault
      // references or note contents to an OS drag destination.
      if(view.editable&&config().features.paste!==false&&e.dataTransfer&&selection instanceof TextSelection&&
         !selection.empty&&$from.sameParent($to)&&$from.parent.type.name!=='pre'&&
         !annotatedRanges(doc).some(r=>r.from<to&&r.to>from&&(r.from<from||r.to>to))){
        try{
          const token=opaqueId()
          e.dataTransfer.clearData()
          e.dataTransfer.setData(dragType,token)
          e.dataTransfer.effectAllowed='move'
          drag={doc,from,to,token,origin:e.isTrusted?e.target:null}
          dragTimer=setTimeout(endDrag,60000)
          return true
        }catch{endDrag()}
      }
      e.preventDefault()
      return true
    },
    dragend(view,e){
      const source=drag,drop=source?.drop
      endDrag()
      if(drop&&e.isTrusted&&e.target===source.origin&&drop.x===e.clientX&&drop.y===e.clientY){
        try{moveRange(view,source,drop.at)}
        catch{report('move','Drag cancelled. Use Cut and Paste to move the text.')}
      }
      return true
    },
    dragover(view,e){
      e.preventDefault()
      if(e.dataTransfer)e.dataTransfer.dropEffect=view.editable&&config().features.paste!==false?(drag?'move':'copy'):'none'
      return true
    },
    drop:insert,
    paste:insert,
  }
  function insert(view,e){
    e.preventDefault()
    const transfer=e.type==='drop'?e.dataTransfer:e.clipboardData
    const literal=plain&&e.type==='paste'
    plain=false
    if(!view.editable||!transfer||config().features.paste===false)return true
    try{
      if(e.type==='drop'&&(drag||transfer.getData(dragType))){
        const source=drag,token=transfer.getData(dragType)
        // WebKit can deliver an empty public payload instead of the custom
        // type. Wait for the browser to confirm the same source and endpoint.
        // Never infer identity from text or move on synthetic empty drops.
        if(!token&&source?.origin&&e.isTrusted&&source.doc===view.state.doc&&
           !transfer.files.length&&!['text/html','text/plain','text/uri-list'].some(t=>transfer.getData(t))){
          source.drop={at:target(view,e).selection.$from,x:e.clientX,y:e.clientY}
          return true
        }
        endDrag()
        if(source&&token===source.token)moveRange(view,source,target(view,e).selection.$from)
        return true
      }
      const html=!literal&&transfer.getData('text/html')
      const text=transfer.getData('text/plain')||''
      if(!literal&&transfer.files?.length){
        if(transfer.files.length!==1)throw Error()
        if(html){
          const box=document.createElement('template')
          box.innerHTML=html
          if(box.content.textContent.trim()||box.content.querySelectorAll('img').length!==1||
             box.content.querySelector(':not(img,meta,span,p,div)'))throw Error()
        }
        void insertFile(view,e,transfer.files[0])
        return true
      }
      if(!html&&!text)return true
      const stripped=move&&move.text.replaceAll('\r','')===text.replaceAll('\r','')
      const local=e.type==='paste'&&stripped&&transfer.getData(sourceType)===move.token
      if(local&&html){
        const before=view.state.doc
        if(!handlePaste(view,e,move.slice))commit(view,view.state.tr.replaceSelection(move.slice))
        if(before!==view.state.doc)clearMove()
        return true
      }
      let doc,loss=false
      if(html){
        // Keep verified public table layout when available. External IDs,
        // assets and review records never enter through the stored-data path.
        if(options.compatibility?.extended&&/<table[\s>]/i.test(html)&&/<colgroup|<(?:figure|table|td|th|caption|figcaption)\b[^>]*\bstyle\s*=|<figcaption[^>]*>\s*<|table-style-block-align-/i.test(html)){
          try{
            const parsed=readFragment(html,{compatibility:options.compatibility})
            if(!parsed.doc.attrs.destinations&&!parsed.report.features.includes('Images'))doc=parsed.doc
          }catch{ /* The clipboard converter reports losses or blocks unsafe input. */ }
        }
        if(!doc)({doc,loss}=officeFragment(html,options))
      }else{
        const grid=text.includes('\t')&&isInTable(view.state)
        const lines=text.replace(/\r\n?/g,'\n').split('\n',grid?1001:undefined)
        const p=s=>schema.node('paragraph',null,s?schema.text(s):null)
        if(grid){
          if(lines.length>1000)throw Error()
          const rows=lines.map(s=>s.split('\t',101)),width=Math.max(...rows.map(r=>r.length))
          if(width>100||width*rows.length>maxTableSlots)throw Error()
          doc=schema.node('doc',null,schema.node('table',null,rows.map(row=>
            schema.node('table_row',null,Array.from({length:width},(_,i)=>schema.node('table_cell',null,p(row[i])))))))
        }else doc=schema.node('doc',null,lines.map(p))
      }
      // Pasted items are new identities even when pasted before the source.
      const tr=target(view,e)
      const data=doc.toJSON()
      function clearIds(node){
        if(node.type==='list_item')delete node.attrs
        node.content?.forEach(clearIds)
      }
      clearIds(data)
      doc=schema.nodeFromJSON(data)
      const lines=doc.content.content.every(child=>child.type.name==='paragraph'&&!child.attrs.format)
      const slice=new Slice(doc.content,lines?1:0,lines?1:0)
      if(e.type==='drop'||!handlePaste(view,e,slice))commit(view,tr.replaceSelection(slice))
      if(stripped){
        clearMove()
        report('move','Pasted without private marks. Undo the paste and cut to recover the original.')
      }else if(loss)report('conversion','Some source formatting is unsupported. Undo or paste as plain text if needed.')
    }catch(err){
      report(err.report?.limitations?.[0]||'clipboard','Insertion blocked. Use Paste as plain text to discard formatting.')
    }
    return true
  }
  return {handlers,reset}
}
