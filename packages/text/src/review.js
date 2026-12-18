import {TextSelection} from 'prosemirror-state'
import {button,commit,el,popupForm} from './ui.js'
import {annotatedRanges} from './records.js'

const id=()=>crypto.randomUUID()
const titles={note:'Footnote',comment:'Comment',suggestion:'Suggest a change',bookmark:'Bookmark'}
function jump(api,ui,from,to=from){
  const {view}=api
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,from,to)).scrollIntoView())
  ui.dialog.close()
  view.focus()
}
export function navigator(api,review){
  const {view,root}=api,s=view.state
  const ui=popupForm(root,review?'Review and notes':'Document outline',()=>{},'Done')
  const entries=[]
  const found=annotatedRanges(s.doc)
  if(!review)s.doc.descendants((node,pos)=>{
    if(node.type.name==='heading'||node.attrs.variant==='title')
      entries.push({pos:pos+1,label:node.textContent||'Untitled heading',level:node.attrs.level||1})
  })
  for(const entry of found){
    const {from,to,type,mark}=entry
    const a=mark.attrs
    if(!review&&type==='bookmark')entries.push({pos:from,label:'Bookmark · '+a.name})
    if(!review||type==='bookmark')continue
    const record=type==='footnote'?s.doc.attrs.footnotes.items.find(n=>n.id===a.id):a
    const label=(a.resolved?'Resolved · ':'')+titles[a.kind||'note']+' · '+s.doc.textBetween(from,to)
    const row=el('div','qt-review-row')
    row.append(button(label,()=>jump(api,ui,from,to)))
    row.append(el('div','',record.title),el('p','',record.body??record.description))
    const kind=a.kind||'note'
    if(api.config().features[kind]!==false)row.append(button(kind==='suggestion'?'Review suggestion':'Review '+titles[kind].toLowerCase(),()=>{
      ui.dialog.close()
      annotate(api,kind,entry)
    }))
    ui.body.append(row)
  }
  if(!review)for(const item of entries.sort((a,b)=>a.pos-b.pos)){
    const b=button(item.label,()=>jump(api,ui,item.pos))
    b.style.marginInlineStart=((item.level||1)-1)*12+'px'
    ui.body.append(b)
  }
  if(!ui.body.childElementCount)ui.body.append(el('p','',review?'Select some text to add a note, comment or suggestion.':'Add headings or bookmarks to navigate this document.'))
  ui.show()
}
export function annotate(api,kind,target){
  const {view,root,ck}=api,s=view.state
  const type=kind==='bookmark'?'bookmark':ck?'footnote':'annotation'
  const ranges=annotatedRanges(s.doc)
  const hit=target||ranges.find(r=>r.type===type&&(s.selection.empty?r.from<=s.selection.from&&s.selection.from<=r.to:r.from<s.selection.to&&r.to>s.selection.from))
  const old=hit?.mark.attrs
  const items=s.doc.attrs.footnotes?.items
  const existing=ck?items?.find(i=>i.id===old?.id):old
  const {from,to}=hit||s.selection
  const selected=s.doc.textBetween(from,to)
  const mark=s.schema.marks[type]
  const valid=selected.trim()&&s.doc.resolve(from).sameParent(s.doc.resolve(to))&&s.doc.resolve(from).parent.type.name!=='pre'
  const ui=popupForm(root,titles[kind],v=>{
    if(!valid)throw Error('Select text in one paragraph first.')
    if(view.state.doc!==s.doc||!view.editable)throw Error('The document has changed.')
    const tr=s.tr
    if(kind==='bookmark'){
      if(ranges.some(r=>r!==hit&&r.mark.attrs.name===v.name))throw Error('Bookmark name already used.')
      tr.addMark(from,to,mark.create({name:v.name}))
    }else{
      const key=old?.id||id()
      if(kind==='note'&&!v.title.trim())throw Error('Enter a footnote title.')
      if(ck){
        const note={...existing,id:key,title:v.title,description:v.body,mentions:existing?.mentions||[]}
        const next=existing?items.map(item=>item.id===key?note:item):[...items,note]
        tr.setDocAttribute('footnotes',{...s.doc.attrs.footnotes,items:next})
        tr.addMark(from,to,mark.create({id:key}))
      }else{
        const data={id:key,kind,title:v.title||'',body:v.body,resolved:!!v.resolved}
        tr.addMark(from,to,mark.create(data))
      }
    }
    commit(view,tr)
  },hit?'Update':'Add')
  if(!valid||old?.kind&&old.kind!==kind||!target&&hit&&!s.selection.empty&&(from>s.selection.from||to<s.selection.to)){
    ui.submit.hidden=true
    ui.body.append(el('p','',!valid?'Select text within one paragraph first.':'This range already contains a review mark. Open Review and notes to edit it.'))
    ui.show()
    return
  }
  ui.body.append(el('blockquote','qt-sample',selected.slice(0,200)))
  if(kind==='bookmark')ui.field('name','Bookmark name','text',old?.name||'',{required:true,pattern:'[A-Za-z][A-Za-z0-9_\\-]{0,80}',placeholder:'chapter-one'})
  else{
    if(kind==='note')ui.field('title','Note title','text',existing?.title||'',{required:true})
    ui.field('body',kind==='note'?'Note text':kind==='comment'?'Comment text':'Replacement text','textarea',
      existing?.body??existing?.description??(kind==='suggestion'?selected:''),{rows:4,required:kind==='comment'})
    if(kind==='comment')ui.field('resolved','Resolved','checkbox',!!old?.resolved)
  }
  function finish(accept){
    if(view.state.doc!==s.doc||!view.editable)return
    const tr=s.tr.removeMark(from,to,mark)
    if(ck){
      const other=annotatedRanges(tr.doc).some(r=>r.mark.attrs.id===old.id)
      if(!other)tr.setDocAttribute('footnotes',{...s.doc.attrs.footnotes,items:items.filter(i=>i.id!==old.id)})
    }
    if(accept){
      tr.insertText(ui.fields.body.value,from,to)
      tr.removeMark(from,from+ui.fields.body.value.length,mark)
    }
    commit(view,tr)
    ui.dialog.close()
  }
  if(hit){
    ui.footer.prepend(button(kind==='suggestion'?'Reject':'Remove',()=>finish(false)))
    if(kind==='suggestion')ui.footer.prepend(button('Accept',()=>finish(true)))
  }
  ui.show()
}
export function revisions(api){
  const {root,view,history}=api
  const ui=popupForm(root,'Saved versions',v=>{
    if(!v.name.trim())throw Error('Enter a version name.')
    history.unshift({name:v.name,doc:view.state.doc})
    history.length=Math.min(20,history.length)
  },'Save version')
  ui.body.append(el('small','','The last 20 versions stay in this editor until the document is replaced or closed.'))
  ui.field('name','Version name','text','',{required:true,maxLength:80})
  for(const item of history){
    const row=el('div','qt-review-row')
    row.append(el('strong','',item.name),el('p','',item.doc.textBetween(0,item.doc.content.size,' ').slice(0,170)))
    row.append(button('Restore',()=>{api.replace(item.doc);ui.dialog.close()}),
      button('Forget',()=>{history.splice(history.indexOf(item),1);row.remove()}))
    ui.body.append(row)
  }
  ui.show()
}
