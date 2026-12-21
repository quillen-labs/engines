import {Decoration,DecorationSet} from 'prosemirror-view'
// Document metadata is separate from application settings and presentation.
const identifier=s=>typeof s==='string'&&/^[\w:-]{1,160}$/.test(s)
const text=s=>typeof s==='string'
function mention(m){
  return m&&!Array.isArray(m)&&['character','library'].includes(m.kind)&&text(m.fileId)&&text(m.entryId)&&text(m.label)&&!!m.label.trim()
    &&(m.detached===true||!!m.fileId&&!!m.entryId)&&(m.personaId==null||text(m.personaId))
}
export function checkRecords(value){
  if(value===undefined)return null
  const ids=new Set()
  if(Array.isArray(value)||value?.version!==1||!Array.isArray(value.items)||!value.items.every(n=>{
    if(!n||Array.isArray(n)||!identifier(n.id)||ids.has(n.id)||!text(n.title)||!n.title.trim()||!text(n.description)||
      !Array.isArray(n.mentions)||!n.mentions.every(mention))return false
    ids.add(n.id)
    return true
  }))throw Object.assign(Error('Invalid footnote records'),{code:'footnote-records'})
  return structuredClone(value)
}
export const opaqueId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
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
// Immutable top-level blocks retain local offsets across edits elsewhere.
const indexes=new WeakMap(),local=new WeakMap(),projections=new WeakMap()
export function annotatedRanges(doc){
  if(indexes.has(doc))return indexes.get(doc)
  const found=[]
  doc.forEach((block,offset)=>{
    if(!local.has(block)){
      const ranges=[],last=new Map()
      block.descendants((node,pos)=>{
        if(!node.isInline)return
        for(const mark of node.marks){
          const type=mark.type.name
          if(!protectedMarks.includes(type))continue
          const prior=last.get(type)
          if(prior?.to===pos&&prior.mark.eq(mark))prior.to+=node.nodeSize
          else{
            const r={from:pos,to:pos+node.nodeSize,mark,type}
            last.set(type,r)
            ranges.push(r)
          }
        }
      })
      local.set(block,ranges)
    }
    for(const r of local.get(block))found.push({...r,from:r.from+offset+1,to:r.to+offset+1})
  })
  indexes.set(doc,found)
  return found
}
export function noteNumbers({doc}){
  if(projections.has(doc))return projections.get(doc)
  const refs=new Map(),decor=[]
  const records=new Map(doc.attrs.footnotes?.items.map(r=>[r.id,r]))
  for(const [index,{from,to,mark,type}] of annotatedRanges(doc).entries()){
    const a=mark.attrs,kind=type==='bookmark'?'bookmark':a.kind||'note'
    const title=a.title||a.name||records.get(a.id)?.title||kind
    const attrs={'data-review-index':String(index),role:'button',tabindex:'0','aria-label':'Open '+kind+' · '+title}
    if(kind==='note'){
      if(!refs.has(a.id))refs.set(a.id,refs.size+1)
      // No trailing widget or artificial line break at the end of a block.
      decor.push(Decoration.inline(to-doc.resolve(to).nodeBefore.nodeSize,to,{class:'qt-note-number','data-number':String(refs.get(a.id))}))
    }
    decor.push(Decoration.inline(from,to,attrs))
  }
  const result=DecorationSet.create(doc,decor)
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

// Captions are atoms in the outer editor. Never invent text offsets inside one.
const captionIndex=new WeakMap()
export function captionNotes(doc){
  if(!doc.attrs.footnotes)return []
  if(captionIndex.has(doc))return captionIndex.get(doc)
  const entries=new Map()
  doc.descendants((node,pos)=>{
    for(const run of node.attrs.captionRuns||[]){
      const id=run.marks?.find(m=>m.type==='footnote')?.attrs.id
      if(!id)continue
      if(!entries.has(id))entries.set(id,{id,pos,type:node.type.name,text:''})
      entries.get(id).text+=run.text||' '
    }
  })
  const values=[...entries.values()]
  captionIndex.set(doc,values)
  return values
}
