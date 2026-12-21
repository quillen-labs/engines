import {releaseView} from './release-view.js'
import {EditorState,Plugin,TextSelection} from 'prosemirror-state'
import {EditorView} from 'prosemirror-view'
import {baseKeymap,toggleMark} from 'prosemirror-commands'
import {keymap} from 'prosemirror-keymap'
import {history,undo,redo} from 'prosemirror-history'
import {legacyLink,supported} from './compat.js'
import {annotatedRanges,noteNumbers} from './records.js'
import {annotate,openReview} from './review.js'
import {button,commit,el,popupForm} from './ui.js'

export function allowsCaption(api,type){
  const c=api.config()
  return api.ck&&(type==='image'||api.options.compatibility.extended)&&api.view.editable&&
    c.panels.includes(type)&&c.features[type]!==false&&c.features.editCaption!==false&&
    c.contextTools.includes('editCaption')&&c[type+'Controls'].includes('caption')
}

// Keep a temporary, single-paragraph editor local to the dialog. Only Apply
// publishes the formatted runs and companion records to the outer history.
export function editCaption(api,pos,noteId){
  const host=api.view,start=host.state.doc,node=start.nodeAt(pos)
  const type=node?.type.name
  if(!['image','table'].includes(type)||!allowsCaption(api,type))return
  const {schema}=host.state,a=node.attrs,table=type==='table'
  const text=(table?a.styleData?.caption:a.caption)||''
  const content=a.captionRuns?.map(run=>schema.nodeFromJSON(run))||(text?schema.text(text):null)
  const doc=schema.node('doc',{footnotes:start.attrs.footnotes},schema.node('paragraph',null,content))
  const ui=popupForm(api.root,table?'Table caption':'Image caption',values=>{
    if(host.state.doc!==start||!allowsCaption(api,type))throw Error('Document or permissions changed. Reopen the caption.')
    const next=view.state.doc,p=next.firstChild
    if(next.eq(doc)&&!values.align&&!a.styleData?.captionAlign)return
    const caption=p.textContent
    if(!caption&&p.childCount)throw Error('Add text or remove the remaining line breaks.')
    const runs=p.content.content.some(n=>!n.isText||n.marks.length)?p.content.toJSON():null
    const tr=host.state.tr.setNodeAttribute(pos,'captionRuns',runs)
    if(table){
      const style={...a.styleData}
      if(caption)style.caption=caption
      else delete style.caption
      if(values.align&&caption)style.captionAlign=values.align
      else delete style.captionAlign
      tr.setNodeAttribute(pos,'styleData',Object.keys(style).length?style:null)
      if(!a.styleData?.caption||annotatedRanges(next).length)tr.setNodeAttribute(pos,'figureCaption',true)
    }else tr.setNodeAttribute(pos,'caption',caption)
    if(next.attrs.footnotes!==start.attrs.footnotes)tr.setDocAttribute('footnotes',next.attrs.footnotes)
    if(!supported(tr.doc,true))throw Error('Keep each footnote in one continuous passage.')
    commit(host,tr)
  },'Apply caption')
  const bar=el('div','qt-caption-actions'),mount=el('div','qt-caption-input')
  bar.setAttribute('role','group')
  bar.setAttribute('aria-label','Caption formatting')
  ui.body.append(bar,mount,el('small','','Select text to format it. Paste inserts plain text. Apply caption saves these changes together.'))
  if(table)ui.field('align','Caption alignment',{'':'Inherit',left:'Left',center:'Center',right:'Right',justify:'Justify'},a.styleData?.captionAlign||'')
  const enabled=id=>api.config().features[id]!==false
  const keys={'Mod-z':undo,'Mod-y':redo,'Mod-Shift-z':redo,
    Enter:(s,d)=>{d(s.tr.replaceSelectionWith(schema.node('hard_break')));return true}}
  const formats=[]
  function tool(label,id,fn){
    const b=button(label,()=>{view.focus();fn()},id)
    bar.append(b)
    return b
  }
  for(const [id,label,key] of [['bold','Bold','Mod-b'],['italic','Italic','Mod-i'],['underline','Underline','Mod-u'],['strike','Strikethrough']]){
    if(!enabled(id))continue
    const mark=schema.marks[id],toggle=toggleMark(mark)
    if(key)keys[key]=toggle
    formats.push([tool(label,id,()=>toggle(view.state,view.dispatch)),mark])
  }
  if(enabled('link'))tool('Link','link',()=>{
    const s=view.state,{from,to}=s.selection
    if(from===to){ui.error.textContent='Select the caption text to link first.';return}
    const link=schema.marks.link
    const form=popupForm(api.root,'Caption link',v=>{
      if(v.href&&!legacyLink(v.href))throw Error('Enter a web, mail, telephone or fragment address.')
      const tr=s.tr.removeMark(from,to,link)
      if(v.href)tr.addMark(from,to,link.create({href:legacyLink(v.href)}))
      commit(view,tr)
    })
    form.field('href','Link address','text',link.isInSet(s.selection.$from.nodeAfter?.marks||[])?.attrs.href||'')
    form.body.append(el('small','','Leave blank to remove the link.'))
    form.show()
  })
  if(api.options.compatibility.extended&&doc.attrs.footnotes&&enabled('note'))tool('Footnote','note',()=>annotate(local,'note'))
  const local={root:api.root,config:api.config,ck:true,get view(){return view}}
  const clipboard=(v,e)=>{
    e.preventDefault()
    if(!e.clipboardData)return true
    const s=v.state,{from,to}=s.selection
    if(e.type==='paste'){
      const value=e.clipboardData.getData('text/plain')
      if(value)v.dispatch(s.tr.insertText(value.replace(/[\r\n]+/g,' ')))
    }else{
      e.clipboardData.setData('text/plain',s.doc.textBetween(from,to,' ',' '))
      if(e.type==='cut'){
        if(s.doc.rangeHasMark(from,to,schema.marks.footnote))ui.error.textContent='Text copied. Remove the footnote before cutting.'
        else v.dispatch(s.tr.deleteSelection())
      }
    }
    return true
  }
  function refresh(s){
    const {empty,$from,from,to}=s.selection
    for(const [b,mark] of formats)b.setAttribute('aria-pressed',String(empty?!!mark.isInSet(s.storedMarks||$from.marks()):s.doc.rangeHasMark(from,to,mark)))
  }
  const view=new EditorView(mount,{
    state:EditorState.create({doc,plugins:[history(),keymap(keys),keymap(baseKeymap),new Plugin({
      filterTransaction(tr){
        if(!tr.docChanged)return true
        const p=tr.doc.firstChild
        if(tr.doc.childCount===1&&p.type.name==='paragraph'&&p.content.content.every(n=>n.isText||n.type.name==='hard_break')&&supported(tr.doc,true))return true
        ui.error.textContent='Use one caption and keep each note continuous.'
        return false
      }
    })]}),
    attributes:{role:'textbox','aria-label':'Caption text','aria-multiline':'true'},
    decorations:noteNumbers,
    handleDOMEvents:{copy:clipboard,cut:clipboard,paste:clipboard,
      drop:(_,e)=>{e.preventDefault();return true},dragstart:(_,e)=>{e.preventDefault();return true},
      click:(_,e)=>{if(e.target.closest('a'))e.preventDefault();return openReview(local,e)},
      keydown:(_,e)=>(e.key==='Enter'||e.key===' ')&&openReview(local,e)},
    dispatchTransaction(tr){
      ui.error.textContent=''
      this.updateState(this.state.apply(tr))
      refresh(this.state)
    }
  })
  ui.dialog.addEventListener('close',()=>releaseView(view),{once:true})
  const range=noteId&&annotatedRanges(doc).find(r=>r.mark.attrs.id===noteId)
  if(range)view.dispatch(view.state.tr.setSelection(TextSelection.create(doc,range.from,range.to)))
  refresh(view.state)
  ui.show()
  view.focus()
}
