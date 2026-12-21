import {TextSelection} from 'prosemirror-state'
import {button,commit,el,popupForm} from './ui.js'
import {annotatedRanges,captionNotes,opaqueId as id} from './records.js'

const titles={note:'Footnote',comment:'Comment',suggestion:'Suggest a change',bookmark:'Bookmark'}
function jump(api,ui,from,to=from){
  const {view}=api
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,from,to)).scrollIntoView())
  ui.dialog.close()
  view.focus()
}
function kindOf(entry){
  return entry.type==='bookmark'?'bookmark':entry.mark.attrs.kind||'note'
}
export function openReview(api,event){
  const node=event.target.closest?.('[data-review-index]')
  if(!node||api.config().disabled||event.shiftKey||event.detail>1)return false
  const ranges=annotatedRanges(api.view.state.doc)
  const entry=ranges[Number(node.dataset.reviewIndex)]
  if(!entry)return false
  const related=ranges.filter(r=>r===entry||r.from<entry.to&&r.to>entry.from)
  if(related.length>1){
    const ui=popupForm(api.root,'Choose review item',()=>{},'Done')
    for(const r of related)ui.body.append(button(titles[kindOf(r)],()=>{
      ui.dialog.close()
      annotate(api,kindOf(r),r)
    }))
    ui.show()
  }else annotate(api,kindOf(entry),entry)
  event.preventDefault()
  return true
}
export function navigator(api,review){
  const {view,root}=api,s=view.state
  const ui=popupForm(root,review?'Review and notes':'Document outline',()=>{},'Done')
  if(review){
    const category=ui.field('category','Show',{all:'All items',note:'Footnotes',comment:'Comments',suggestion:'Suggestions',bookmark:'Bookmarks'},'all')
    const empty=el('small','','No items in this category.')
    empty.hidden=true
    ui.body.append(empty)
    category.oninput=()=>{
      for(const row of ui.body.querySelectorAll('.qt-review-row'))row.hidden=category.value!=='all'&&row.dataset.kind!==category.value
      empty.hidden=!!ui.body.querySelector('.qt-review-row:not([hidden])')
    }
  }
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
    if(!review)continue
    const record=type==='footnote'?s.doc.attrs.footnotes.items.find(n=>n.id===a.id):a
    const label=(a.resolved?'Resolved · ':'')+titles[kindOf(entry)]+' · '+s.doc.textBetween(from,to)
    const row=el('div','qt-review-row')
    row.append(button(label,()=>jump(api,ui,from,to)))
    row.append(el('div','',record.name||record.title),el('p','',record.body??record.description))
    const kind=kindOf(entry)
    row.dataset.kind=kind
    if(api.config().features[kind]!==false)row.append(button(kind==='suggestion'?'Review suggestion':'Review '+titles[kind].toLowerCase(),()=>{
      ui.dialog.close()
      annotate(api,kind,entry)
    }))
    ui.body.append(row)
  }
  const captions=review?captionNotes(s.doc):[]
  for(const entry of captions){
    const note=s.doc.attrs.footnotes.items.find(n=>n.id===entry.id)
    const row=el('div','qt-review-row')
    row.dataset.kind='note'
    const label='Caption footnote · '+entry.text
    if(api.allowsCaption(entry.type)&&api.config().features.note!==false){
      row.append(button(label,()=>{
        if(view.state.doc!==s.doc)return
        ui.dialog.close()
        api.editCaption(entry.pos,entry.id)
      }))
    }else row.append(el('strong','',label))
    row.append(el('div','',note.title),el('p','',note.description))
    ui.body.append(row)
  }
  if(!review)for(const item of entries.sort((a,b)=>a.pos-b.pos)){
    const b=button(item.label,()=>jump(api,ui,item.pos))
    b.style.marginInlineStart=((item.level||1)-1)*12+'px'
    ui.body.append(b)
  }
  if(review?!found.length&&!captions.length:!entries.length)ui.body.append(el('p','',review?'Select some text to add a note, comment or suggestion.':'Add headings or bookmarks to navigate this document.'))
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
  const selection=TextSelection.between(s.selection.$from,s.selection.$to)
  const {from,to}=hit||selection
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
  if(hit){
    ui.dialog.classList.add('qt-annotation')
    ui.body.append(button('Go to text',()=>jump(api,ui,from,to)))
  }
  if(!valid||old?.kind&&old.kind!==kind||!target&&hit&&!s.selection.empty&&(from>selection.from||to<selection.to)){
    ui.submit.hidden=true
    ui.body.append(el('p','',!valid?'Select text within one paragraph first.':'This range already contains a review mark.'))
    if(hit)ui.body.append(button('Open existing review',()=>{ui.dialog.close();annotate(api,kindOf(hit),hit)}))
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
  if(!view.editable||api.config().features[kind]===false){
    ui.submit.hidden=true
    for(const field of Object.values(ui.fields))field.disabled=true
  }else if(hit){
    if(kind==='comment')ui.footer.prepend(button(old.resolved?'Reopen':'Resolve',()=>{
      ui.fields.resolved.checked=!old.resolved
      ui.form.requestSubmit()
    }))
    ui.footer.prepend(button(kind==='suggestion'?'Reject':'Remove',()=>finish(false)))
    if(kind==='suggestion')ui.footer.prepend(button('Accept',()=>finish(true)))
  }
  ui.show()
  if(hit){
    const anchor=view.dom.querySelector('[data-review-index="'+ranges.indexOf(hit)+'"]')
    if(!anchor)return
    const rect=anchor.getBoundingClientRect(),box=ui.dialog.getBoundingClientRect()
    const above=rect.top-box.height-10,below=rect.bottom+10
    if(above>0||below+box.height<innerHeight){
      ui.dialog.style.setProperty('--review-height',box.height+'px')
      ui.dialog.style.setProperty('--review-top',(below+box.height<innerHeight?below:above)+'px')
      ui.dialog.style.setProperty('--review-left',Math.max(4,Math.min(innerWidth-box.width-4,rect.left))+'px')
    }
  }
}
