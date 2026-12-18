import {Decoration,DecorationSet} from 'prosemirror-view'
// Document metadata is separate from application settings and presentation.
const identifier=s=>typeof s==='string'&&/^[\w:-]{1,160}$/.test(s)
const text=s=>typeof s==='string'
function mention(m){
  return m&&['character','library'].includes(m.kind)&&text(m.fileId)&&text(m.entryId)&&text(m.label)&&!!m.label.trim()
    &&(m.detached===true||!!m.fileId&&!!m.entryId)&&(m.personaId==null||text(m.personaId))
}
export function checkRecords(value){
  if(value===undefined)return null
  const ids=new Set()
  if(value?.version!==1||!Array.isArray(value.items)||!value.items.every(n=>{
    if(!n||!identifier(n.id)||ids.has(n.id)||!text(n.title)||!n.title.trim()||!text(n.description)||
      !Array.isArray(n.mentions)||!n.mentions.every(mention))return false
    ids.add(n.id)
    return true
  }))throw Object.assign(Error('Invalid footnote records'),{code:'footnote-records'})
  return structuredClone(value)
}
export const protectedMarks=['annotation','footnote','bookmark']
export const recordMarks={
  footnote:{attrs:{id:{}},inclusive:false,toDOM:m=>['span',{'data-dv-footnote':m.attrs.id},0]},
  annotation:{
    attrs:{id:{},kind:{},title:{},body:{},resolved:{default:false}},inclusive:false,
    parseDOM:[{tag:'span[data-qt-annotation]',getAttrs(e){
      try{
        const a=JSON.parse(e.dataset.qtAnnotation)
        return identifier(a.id)&&['note','comment','suggestion'].includes(a.kind)&&text(a.title)&&text(a.body)&&typeof a.resolved==='boolean'?a:false
      }catch{return false}
    }}],
    toDOM:m=>['span',{'data-qt-annotation':JSON.stringify(m.attrs),'data-kind':m.attrs.kind,'data-resolved':String(m.attrs.resolved)},0],
  },
  bookmark:{attrs:{name:{}},inclusive:false,parseDOM:[{tag:'span[data-qt-bookmark]',getAttrs:e=>/^[A-Za-z][\w-]{0,80}$/.test(e.dataset.qtBookmark)?{name:e.dataset.qtBookmark}:false}],
    toDOM:m=>['span',{'data-qt-bookmark':m.attrs.name},0]},
  language:{attrs:{lang:{},dir:{}},parseDOM:[{tag:'span[lang][dir]',getAttrs:e=>/^[a-zA-Z]{2,8}(-[a-zA-Z0-9]{1,8})*$/.test(e.lang)&&['ltr','rtl','auto'].includes(e.dir)?{lang:e.lang,dir:e.dir}:false}],
    toDOM:m=>['span',{lang:m.attrs.lang,dir:m.attrs.dir},0]},
}
export function annotatedRanges(doc){
  const found=[]
  doc.descendants((node,pos)=>{
    if(!node.isInline)return
    for(const mark of node.marks){
      const type=mark.type.name
      if(!protectedMarks.includes(type))continue
      const prior=found.findLast(r=>r.to===pos&&r.mark.eq(mark))
      if(prior)prior.to=pos+node.nodeSize
      else found.push({from:pos,to:pos+node.nodeSize,mark,type})
    }
  })
  return found
}
const projections=new WeakMap()
export function noteNumbers({doc}){
  if(projections.has(doc))return projections.get(doc)
  const refs=new Map()
  doc.descendants((node,pos)=>{
    if(!node.isText)return
    for(const mark of node.marks){
      const a=mark.attrs
      if(mark.type.name!=='footnote'&&a.kind!=='note')continue
      const title=a.title??doc.attrs.footnotes?.items.find(i=>i.id===a.id)?.title
      refs.set(a.id,{to:pos+node.nodeSize,title,number:refs.get(a.id)?.number??refs.size+1})
    }
  })
  const result=DecorationSet.create(doc,[...refs.values()].map(({to,title,number})=>
    Decoration.widget(to,()=>{
      const sup=document.createElement('sup')
      sup.className='qt-note-number'
      sup.dataset.number=number
      sup.title=title||'Footnote'
      sup.setAttribute('aria-label','Footnote '+number+' '+sup.title)
      sup.setAttribute('role','note')
      return sup
    },{side:-1,ignoreSelection:true})))
  projections.set(doc,result)
  return result
}
export function readableNotes(container,records){
  const list=document.createElement('ol'),numbers=new Map(),anchors=new Map()
  for(const span of container.querySelectorAll('span[data-qt-annotation],span[data-dv-footnote],span[data-qt-bookmark]')){
    const {qtAnnotation,dvFootnote,qtBookmark}=span.dataset
    if(qtBookmark){
      if(!anchors.has(qtBookmark))span.id=qtBookmark
      anchors.set(qtBookmark,true)
      span.removeAttribute('data-qt-bookmark')
      continue
    }
    const a=qtAnnotation?JSON.parse(qtAnnotation):records?.items.find(i=>i.id===dvFootnote)
    // Reading copies omit review text, including pending replacements.
    if(a&&(!qtAnnotation||a.kind==='note')){
      if(!numbers.has(a.id)){
        const li=document.createElement('li')
        li.textContent=a.title+' — '+(a.description??a.body)
        list.append(li)
        numbers.set(a.id,{number:list.childElementCount})
      }
      numbers.get(a.id).last=span
    }
    for(const key of ['data-qt-annotation','data-dv-footnote','data-kind','data-resolved'])span.removeAttribute(key)
  }
  for(const {last,number} of numbers.values()){
    const ref=document.createElement('sup')
    ref.textContent='['+number+']'
    last.after(ref)
  }
  if(list.childElementCount){
    const h=document.createElement('h2')
    h.textContent='Notes'
    container.append(h,list)
  }
}
