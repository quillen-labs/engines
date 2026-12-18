
// CKEditor 5 fragment contract v1. Parse in an inert template and build
// typed nodes explicitly so unknown attributes cannot disappear silently.
import {checkRecords} from './records.js'
import {styleMarks,wrapMarks,extendedTools} from './conversion.js'
import {Plugin} from 'prosemirror-state'
import {TableMap} from 'prosemirror-tables'
import {schema,readDraft,htmlOf,linkTarget} from './document.js'
import {validImage} from './images.js'

export const compatibleTools=new Set('writingTools outline characters officePaste source caseChange revisions embed undo redo block bold italic link table image bullets numbers outdent indent quote paste find help fullscreen focus'.split(' '))
export const ckTableControls=['rows','columns','headers','merge','split','delete']
export const ckImageControls=['alt','caption','replace']
export const ckBlocks=['normal','h2','h3','h4','quote']
export function legacyLink(value) {
  const v=value.trim()
  return /^(?:#[\w.-]+|tel:\+?[0-9().-]+)$/i.test(v)?v:linkTarget(v)
}
const id=()=>'e'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
function check(ok,code='structure'){
  if(!ok)throw Object.assign(Error('Unsupported draft '+code),{code})
}
const tag=e=>e?.localName
function attrs(e,allowed=''){
  check(e?.namespaceURI==='http://www.w3.org/1999/xhtml')
  for(const a of e.attributes)check(allowed.split(' ').includes(a.name),a.name==='data-dv-footnote'?'footnotes':'attribute')
}
function children(e){
  const nodes=[...e.childNodes].filter(n=>n.nodeType!==3||/[^\t\n\r ]/.test(n.data))
  check(nodes.every(n=>n.nodeType===1))
  return nodes
}
function picture(e,inline,r) {
  const img=inline?e:e.firstElementChild
  check(tag(img)==='img','image')
  let caption='',align='center',width=100,position=inline?'inline':'block',print=null,classes='',style=''
  if(!inline){
    attrs(e,'class style data-dv-print-page')
    const parts=children(e)
    check(parts.length===1||parts.length===2&&tag(parts[1])==='figcaption','caption')
    if(parts[1]){
      attrs(parts[1])
      check(parts[1].childNodes.length===1&&parts[1].firstChild.nodeType===3,'formatted-caption')
      caption=parts[1].textContent
    }
    classes=e.className
    const styles=[...e.classList].filter(x=>!['image','image_resized'].includes(x))
    const kind=styles[0]||''
    check(styles.length<=1&&(!kind||/^image-style-(side|(block-)?align-(left|right|center))$/.test(kind)),'image-style')
    if(kind.endsWith('left'))align='left'
    if(kind.endsWith('right')||kind.endsWith('side'))align='right'
    if(kind&&align!=='center'&&!kind.includes('block'))position=align
    style=e.getAttribute('style')||''
    if(e.hasAttribute('style')){
      const m=/^\s*width:\s*(\d+(?:\.\d+)?)%\s*;?\s*$/.exec(style)
      check(m&&+m[1]>0&&+m[1]<=100,'image-width')
      width=+m[1]
    }
    print=e.getAttribute('data-dv-print-page')
    check(print===null||print==='v1','print-layout')
    if(print||style||kind&&kind!=='image-style-side')r.keep.add('Image layout requires matching host plugins')
  }
  attrs(img,'src alt width height style')
  const src=img.getAttribute('src')
  check(validImage(src),'image-source')
  const dimensions={}
  for(const k of ['width','height'])if(img.hasAttribute(k)){
    check(/^[1-9]\d{0,5}$/.test(img.getAttribute(k)),'image-size')
    dimensions[k]=img.getAttribute(k)
  }
  if(img.hasAttribute('style')){
    const ratio=/^\s*aspect-ratio:\s*(\d+)\s*\/\s*(\d+)\s*;?\s*$/.exec(img.getAttribute('style'))
    check(ratio&&dimensions.width===ratio[1]&&dimensions.height===ratio[2],'image-ratio')
    dimensions.style=img.getAttribute('style')
  }
  r.features.add('Images')
  if(src.startsWith('dvimg:'))r.features.add('Stored references')
  return schema.node(inline?'inlineImage':'image',{src,alt:img.getAttribute('alt'),caption,width,align,print,
    effects:{position},legacy:{classes,style,dimensions}})
}
function parseCK(html,r,options){
  const extended=!!options.compatibility.extended
  const records=checkRecords(options.footnotes)
  const known=new Set(records?.items.map(i=>i.id))
  const root=document.createElement('template')
  root.innerHTML=html
  const ids=new Set()
  const markNames={...(extended?{u:'underline',s:'strike',del:'strike',code:'code',sup:'sup',sub:'sub'}:{}),i:'italic',em:'italic',strong:'bold',b:'bold',a:'link'}
  function inline(nodes,marks=[]){
    const out=[]
    for(const n of nodes){
      if(n.nodeType===3){
        if(n.data)out.push(schema.text(n.data,marks))
        continue
      }
      const t=tag(n)
      if(t==='img'){check(!marks.length,'linked-image');out.push(picture(n,true,r));continue}
      if(t==='span'&&n.hasAttribute('data-dv-footnote')){
        attrs(n,'data-dv-footnote')
        const id=n.dataset.dvFootnote
        check(known.has(id)&&n.textContent&&!marks.some(m=>m.type.name==='footnote'),'footnotes')
        r.keep.add('Save footnote records with the HTML')
        r.features.add('Footnotes')
        out.push(...inline(n.childNodes,[...marks,schema.mark('footnote',{id})]))
        continue
      }
      if(extended&&t==='span'&&n.hasAttribute('style')){
        attrs(n,'style')
        const next=styleMarks(n.getAttribute('style'))
        check(n.firstChild&&!next.some(m=>marks.some(x=>x.type===m.type)),'styles')
        r.features.add('Typography')
        out.push(...inline(n.childNodes,[...marks,...next]))
        continue
      }
      attrs(n,t==='a'?'href':'')
      if(t==='br'){out.push(schema.node('hard_break',null,null,marks));continue}
      const kind=Object.hasOwn(markNames,t)&&markNames[t]
      check(kind&&n.firstChild&&!marks.some(m=>m.type.name===kind),'inline-mark')
      if(kind==='sup'||kind==='sub')check(!marks.some(m=>['sup','sub'].includes(m.type.name)))
      const href=n.getAttribute('href')
      if(t==='a')check(href&&legacyLink(href)===href,'link')
      r.features.add(kind)
      out.push(...inline(n.childNodes,[...marks,schema.mark(kind,t==='a'?{href}:null)]))
    }
    return out
  }
  function textblock(nodes,level,format=null){
    const content=inline(nodes)
    const last=content.at(-1)
    if(last?.isText&&!last.marks.length&&last.text==='\u00a0'&&(content.length===1||content.at(-2).type.name==='hard_break')){
      content.pop()
      r.notes.add('Empty line fillers')
    }
    return schema.node(level?'heading':'paragraph',level?{level,format}:{format},content)
  }
  const blockTags=['hr','pre','div','p','h2','h3','h4','ul','ol','table','figure','blockquote']
  function mixed(el){
    const nodes=[...el.childNodes],first=nodes.findIndex(n=>blockTags.includes(tag(n)))
    const result=[]
    if(first!==0&&!(first>0&&nodes.slice(0,first).every(n=>n.nodeType===3&&!/[^\s]|\u00a0/.test(n.data)))){
      result.push(textblock(first<0?nodes:nodes.slice(0,first)))
      r.notes.add('Implicit paragraphs')
    }
    if(first>=0)for(const child of nodes.slice(first)){
      if(child.nodeType===3&&!/[^\t\n\r ]/.test(child.data))continue
      result.push(block(child))
    }
    return result
  }
  function table(e,figure,legend){
    attrs(e)
    r.features.add('Tables')
    const rows=[]
    let count=0
    const groups=children(e)
    const metadata={}
    if(figure?.hasAttribute('style')){
      const m=/^\s*width:\s*(\d+(?:\.\d+)?)%\s*;?\s*$/.exec(figure.getAttribute('style'))
      check(m&&+m[1]>=10&&+m[1]<=100,'table-width')
      metadata.width=+m[1]
    }
    const label=tag(groups[0])==='caption'?groups.shift():legend
    if(label){
      check(!legend||label===legend,'duplicate-caption')
      attrs(label)
      check(label.childNodes.length===1&&label.firstChild.nodeType===3,'formatted-caption')
      metadata.caption=label.textContent
    }
    const styleData=Object.keys(metadata).length?metadata:null
    if(styleData)r.keep.add('Table caption or width requires matching host plugins')
    check(/^(thead)?(tbody)?$/.test(groups.map(tag).join('')),'table-section')
    for(const group of groups){
      attrs(group)
      for(const row of children(group)){
        check(tag(row)==='tr','row')
        attrs(row)
        const cells=children(row).map(cell=>{
          const header=tag(cell)==='th'
          check((header||tag(cell)==='td')&&(tag(group)!=='thead'||header),'cell')
          attrs(cell,header?'rowspan colspan scope':'rowspan colspan')
          const span={}
          for(const k of ['rowspan','colspan']){
            const value=cell.getAttribute(k)??'1'
            check(/^(?:[1-9]\d?|100)$/.test(value),'span')
            span[k]=Number(value)
          }
          if(cell.hasAttribute('scope'))check(cell.scope===(tag(group)==='thead'||!rows.length&&[...row.cells].every(c=>tag(c)==='th')?'col':'row'),'scope')
          count+=span.colspan*span.rowspan
          check(count<=50000,'table-size')
          return schema.node(header?'table_header':'table_cell',span,mixed(cell))
        })
        rows.push(schema.node('table_row',null,cells))
      }
    }
    check(rows.length&&rows.length<=1000,'table-size')
    const node=schema.node('table',{styleData,figureCaption:!!legend},rows)
    check(!TableMap.get(node).problems&&TableMap.get(node).width,'table')
    return node
  }
  function block(e){
    check(e?.nodeType===1)
    const t=tag(e)
    if(t==='figure'&&e.classList.contains('image'))return picture(e,false,r)
    if(extended&&['p','h2','h3','h4'].includes(t)&&e.hasAttribute('style')){
      attrs(e,'style')
      const a=/^\s*text-align:\s*(left|center|right|justify)\s*;?\s*$/.exec(e.getAttribute('style'))
      check(a,'alignment')
      r.features.add('Alignment')
      return textblock(e.childNodes,Number(t[1])||null,{align:a[1]})
    }
    if(extended&&t==='ol'){
      attrs(e,'start reversed')
      const value=e.getAttribute('start')??'1'
      check(/^[1-9]\d{0,6}$/.test(value),'start')
      const list=makeList(e)
      return schema.node('ordered_list',{order:Number(value),reversed:e.hasAttribute('reversed')},list.content)
    }
    if(extended&&t==='hr'){attrs(e);r.features.add('Dividers');return schema.node('rule')}
    if(extended&&t==='pre'){
      attrs(e)
      const code=e.firstChild
      check(e.childNodes.length===1&&tag(code)==='code'&&[...code.childNodes].every(n=>n.nodeType===3),'code')
      attrs(code,'class')
      check(!code.className||code.className==='language-plaintext','code-language')
      r.features.add('Code blocks')
      return schema.node('pre',null,code.textContent?schema.text(code.textContent):null)
    }
    if(extended&&t==='div'&&e.className==='page-break'){
      attrs(e,'class style')
      const child=e.firstChild
      check(e.childNodes.length===1&&tag(child)==='span'&&child.innerHTML==='&nbsp;'&&/^page-break-after:\s*always;?$/.test(e.getAttribute('style'))&&/^display:\s*none;?$/.test(child.getAttribute('style')),'page-break')
      attrs(child,'style')
      r.features.add('Page breaks')
      return schema.node('pageBreak')
    }
    attrs(e,t==='figure'?(e.className==='table'?'class style':'class'):'')
    if(t==='p'||/^h[234]$/.test(t)){
      if(t!=='p')r.features.add('Headings')
      return textblock(e.childNodes,Number(t[1])||null)
    }
    if(t==='blockquote'){
      r.features.add('Quotes')
      return schema.node('blockquote',null,children(e).map(block))
    }
    if(t==='ul'||t==='ol')return makeList(e)
    function makeList(e){
      r.features.add('Lists')
      return schema.node(t==='ul'?'bullet_list':'ordered_list',null,children(e).map(li=>{
        check(tag(li)==='li','list')
        attrs(li,'data-list-item-id')
        let key=li.getAttribute('data-list-item-id')
        if(key===null){key=id();r.notes.add('New list identifiers')}
        check(/^[\w.-]{1,128}$/.test(key)&&!ids.has(key),'list-identifier')
        ids.add(key)
        return schema.node('list_item',{itemId:key},mixed(li))
      }))
    }
    if(t==='table')return table(e)
    if(t==='figure'){
      const [child,...extra]=children(e)
      if(e.className==='table'&&tag(child)==='table'){
        check(!extra.length||extra.length===1&&tag(extra[0])==='figcaption','table-figure')
        return table(child,e,extra[0])
      }
      check(child&&!extra.length,'figure')
      if(e.className==='media'&&tag(child)==='oembed'){
        attrs(child,'url')
        const url=child.getAttribute('url')
        check(!child.firstChild&&url&&/^https:\/\//.test(url)&&legacyLink(url),'embed')
        r.keep.add('Inert media reference')
        r.features.add('Media')
        return schema.node('savedEmbed',{url})
      }
    }
    check(false,'block')
  }
  const content=children(root.content).map(block)
  return schema.node('doc',{footnotes:records},content.length?content:schema.node('paragraph'))
}

// Render using an inert document. No URL from a draft is fetched while serializing.
export function writeCK(doc) {
  const box=document.createElement('template'),inert=box.content.ownerDocument
  const el=t=>inert.createElement(t)
  function render(node,short=false){
    const type=node.type.name,a=node.attrs
    if(node.isText||type==='hard_break'){
      let out=node.isText?inert.createTextNode(node.text):el('br')
      return wrapMarks(node,out,el)
    }
    if(type==='rule')return el('hr')
    if(type==='pageBreak'){
      const d=el('div'),s=el('span')
      d.className='page-break'
      d.setAttribute('style','page-break-after:always;')
      s.setAttribute('style','display:none;')
      s.textContent='\u00a0'
      d.append(s)
      return d
    }
    if(type==='pre'){
      const pre=el('pre'),code=el('code')
      code.className='language-plaintext'
      code.textContent=node.textContent
      pre.append(code)
      return pre
    }
    if(type==='savedEmbed'){
      const f=el('figure'),child=el('oembed')
      f.className='media'
      child.setAttribute('url',a.url)
      f.append(child)
      return f
    }
    if(type==='inlineImage'||type==='image'){
      const img=el('img')
      img.setAttribute('src',a.src)
      if(a.alt!==null)img.setAttribute('alt',a.alt)
      for(const [k,v] of Object.entries(a.legacy?.dimensions||{}))img.setAttribute(k,v)
      if(type==='inlineImage')return img
      const f=el('figure')
      f.className=a.legacy?.classes||'image'+(a.align==='center'?'':' image-style-align-'+a.align)
      if(a.print)f.setAttribute('data-dv-print-page',a.print)
      if(a.legacy?.style)f.setAttribute('style',a.legacy.style)
      f.append(img)
      if(a.caption){const c=el('figcaption');c.textContent=a.caption;f.append(c)}
      return f
    }
    if(type==='table'){
      const f=el('figure'),table=el('table')
      f.className='table'
      f.append(table)
      if(a.styleData?.width)f.setAttribute('style','width:'+a.styleData.width+'%')
      if(a.styleData?.caption){
        const caption=el(a.figureCaption?'figcaption':'caption')
        caption.textContent=a.styleData.caption
        ;(a.figureCaption?f:table).append(caption)
      }
      let group
      node.forEach(row=>{
        const top=group?.localName!=='tbody'&&row.childCount&&row.content.content.every(c=>c.type.name==='table_header')
        const name=top?'thead':'tbody'
        if(group?.localName!==name){group=el(name);table.append(group)}
        group.append(render(row))
      })
      return f
    }
    const names={paragraph:'p',heading:'h'+a.level,blockquote:'blockquote',ordered_list:'ol',bullet_list:'ul',
      list_item:'li',table_row:'tr',table_header:'th',table_cell:'td'}
    check(names[type],'node')
    const result=short?inert.createDocumentFragment():el(names[type])
    if(a.format?.align)result.setAttribute('style','text-align:'+a.format.align+';')
    if(type==='ordered_list'){
      if(a.order!==1)result.setAttribute('start',a.order)
      if(a.reversed)result.setAttribute('reversed','reversed')
    }
    const cell=type==='table_header'||type==='table_cell'
    if(cell)for(const k of ['rowspan','colspan'])if(a[k]>1)result.setAttribute(k,a[k])
    if(type==='list_item')result.setAttribute('data-list-item-id',a.itemId)
    const implicit=(cell&&node.childCount===1||type==='list_item'&&node.content.content.slice(1).every(n=>['ordered_list','bullet_list'].includes(n.type.name)))
    node.forEach((child,_,i)=>result.append(render(child,implicit&&!child.attrs.format&&!i&&child.type.name==='paragraph')))
    if(node.isTextblock){
      if(!node.childCount||node.lastChild.type.name==='hard_break')result.append('\u00a0')
      // Encode significant spaces even at boundaries between differently marked runs.
      const walk=inert.createTreeWalker(result,5)
      let start=true,last=null
      function trimEnd(){
        if(last?.data.endsWith(' '))last.data=last.data.slice(0,-1)+'\u00a0'
      }
      for(let n=walk.nextNode();n;n=walk.nextNode()){
        if(n.nodeType===3){
          n.data=n.data.replace(/ +/g,(s,i)=>i===0&&start?'\u00a0'.repeat(s.length):' '+'\u00a0'.repeat(s.length-1))
          start=n.data.endsWith(' ')
          last=n
        }else if(['br','img'].includes(tag(n))){
          if(tag(n)==='br')trimEnd()
          start=tag(n)==='br'
          last=null
        }
      }
      trimEnd()
    }
    return result
  }
  if(doc.childCount===1&&doc.firstChild.type.name==='paragraph'&&!doc.firstChild.childCount)return ''
  doc.forEach(child=>box.content.append(render(child)))
  return box.innerHTML
}

export function formatOf(options){
  const c=options?.compatibility
  if(c===undefined)return 'native'
  if(c?.extended!==undefined&&(typeof c.extended!=='boolean'||c.format!=='ckeditor5'))throw Error('Invalid extended configuration')
  if(!c||!['native','ckeditor5'].includes(c.format)||c.unsupported!==undefined&&c.unsupported!=='reject')throw Error('Unsupported compatibility settings')
  return c.format
}
export function readFragment(html,options={}){
  const format=formatOf(options)
  const r={features:new Set(),notes:new Set(),keep:new Set()}
  try{
    check(typeof html==='string','input')
    const doc=format==='ckeditor5'?parseCK(html,r,options):readDraft(html)
    if(html!==(format==='ckeditor5'?writeCK(doc):htmlOf(doc))&&html)r.notes.add('HTML representation after editing')
    const report={version:1,format,status:r.keep.size?'preserved':r.notes.size?'normalized':'editable',
      features:[...r.features],normalizations:[...r.notes],limitations:[...r.keep]}
    return {doc,report}
  }catch(err){
    const issue=typeof err.code==='string'?err.code:'markup'
    const report={version:1,format,status:'blocked',features:[...r.features],normalizations:[],limitations:[issue]}
    throw Object.assign(Error('Unsupported draft '+issue+'. Keep the original unchanged.'),{report})
  }
}
export function inspectHTML(html,options={}){
  try{return readFragment(html,options).report}
  catch(e){if(e.report)return e.report;throw e}
}

// Repair identifiers in the same history event as a split, paste or list conversion.
export const listIdentity=()=>new Plugin({
  appendTransaction(transactions,old,state){
    if(!transactions.some(t=>t.docChanged))return
    const seen=new Set(),tr=state.tr
    state.doc.descendants((node,pos)=>{
      if(node.type.name!=='list_item')return
      let key=node.attrs.itemId
      if(!key||seen.has(key)){key=id();tr.setNodeAttribute(pos,'itemId',key)}
      seen.add(key)
    })
    return tr.docChanged?tr:null
  },
})
export function supported(doc,extended){
  let ok=!doc.attrs.background
  doc.descendants(node=>{
    const a=node.attrs,t=node.type.name
    if(['task','media'].includes(t)||!extended&&['pre','rule','pageBreak'].includes(t)||a.format&&(!extended||Object.keys(a.format).some(k=>k!=='align'))||(a.styleData&&(t!=='table'||Object.keys(a.styleData).some(k=>!['width','caption'].includes(k))))||a.colwidth||a.variant||
       t==='heading'&&![2,3,4].includes(a.level)||!extended&&t==='ordered_list'&&(a.order!==1||a.reversed)||
       node.marks.some(m=>m.type.name==='footnote'?!doc.attrs.footnotes?.items.some(n=>n.id===m.attrs.id):
        !['link','italic','bold'].includes(m.type.name)&&!(extended&&extendedTools.includes(m.type.name))))ok=false
    return ok
  })
  return ok
}
