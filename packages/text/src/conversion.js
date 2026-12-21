import {DOMParser} from 'prosemirror-model'
import {boundedTableMap,maxTableSlots} from './table-layout.js'
import {schema,linkTarget} from './document.js'
import {family} from './formats.js'

export const extendedTools='underline strike sup sub code left center right justify font size color highlight paint clear rule pageBreak listSettings'.split(' ')
const props={font:'font-family',size:'font-size',color:'color',highlight:'background-color'}
export function styleMarks(raw){
  const marks=[]
  for(const entry of raw.split(';')){
    if(!entry.trim())continue
    const split=entry.indexOf(':'),k=entry.slice(0,split).trim().toLowerCase()
    let value=entry.slice(split+1).trim()
    const name=Object.keys(props).find(key=>props[key]===k)
    if(!name||split<0||marks.some(m=>m.type.name===name))throw Error()
    if(name==='font'){
      value=value.replace(/^(['"])(.+)\1$/,'$2')
      if(!family.test(value))throw Error()
    }else if(name==='size'){
      if(!/^\d+(\.\d+)?px$/.test(value))throw Error()
      value=parseFloat(value)
      if(value<8||value>144)throw Error()
    }else{
      const rgb=/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(value)
      if(rgb&&rgb.slice(1).every(x=>Number(x)<=255))value='#'+rgb.slice(1).map(x=>Number(x).toString(16).padStart(2,'0')).join('')
      if(/^#[\da-f]{3}$/i.test(value))value='#'+[...value.slice(1)].map(c=>c+c).join('')
      if(!/^#[\da-f]{6}$/i.test(value))throw Error()
    }
    marks.push(schema.mark(name,{value}))
  }
  if(!marks.length)throw Error()
  return marks
}
export function wrapMarks(node,out,el){
  const styles=[]
  for(const mark of [...node.marks].reverse()){
    const name=mark.type.name
    if(props[name]){
      styles.push(props[name]+':'+mark.attrs.value+(name==='size'?'px':'')+';')
      continue
    }
    const t={link:'a',bold:'strong',italic:'i',underline:'u',strike:'s',sup:'sup',sub:'sub',code:'code',footnote:'span'}[name]
    if(!t)throw Error('Unsupported mark')
    const wrapper=el(t)
    if(name==='link')wrapper.setAttribute('href',mark.attrs.href)
    if(name==='footnote')wrapper.setAttribute('data-dv-footnote',mark.attrs.id)
    wrapper.append(out)
    out=wrapper
  }
  if(styles.length){
    const wrapper=el('span')
    wrapper.setAttribute('style',styles.sort().join(''))
    wrapper.append(out)
    out=wrapper
  }
  return out
}

// Untrusted clipboard only. Reconstruct typed nodes in a detached template.
export function officeFragment(raw,options){
  const template=document.createElement('template')
  if(raw.includes('\0'))throw Error('Invalid clipboard text')
  template.innerHTML=raw
  const root=template.content
  const inert=root.ownerDocument
  const reject=()=>{throw Error('Unsupported clipboard content')}
  if(root.querySelector('img,svg,video,audio,object,iframe,embed,canvas,math,script,form,input,template,base,link,meta[http-equiv]'))reject()
  let loss=false,area=0
  for(const n of root.querySelectorAll('*')){
    if(n.namespaceURI!=='http://www.w3.org/1999/xhtml')reject()
    for(const a of n.attributes){
      if(/^on|^(src|srcset|action|poster|formaction|srcdoc|data-dv-.+|data-qt-.+|data-unknown)$/i.test(a.name))reject()
      if(a.name==='href'&&(n.localName!=='a'||linkTarget(a.value)!==a.value))reject()
      if(a.name==='style'&&/url\s*\(|expression\s*\(|@import/i.test(a.value))reject()
    }
    if(n.matches('td,th')){
      const dims=['colspan','rowspan'].map(k=>n.getAttribute(k)??'1')
      if(dims.some(v=>!/^([1-9]\d?|100)$/.test(v)))reject()
      area+=dims[0]*dims[1]
      if(area>maxTableSlots)reject()
    }
  }
  const comments=document.createTreeWalker(root,128),remove=[]
  while(comments.nextNode())remove.push(comments.currentNode)
  remove.forEach(n=>n.remove())
  root.querySelectorAll('style,meta,link,xml,title,head').forEach(n=>n.remove())
  const paragraphs=[...root.querySelectorAll('p')]
  // Recover flat Office list runs only when a marker can be identified.
  let list
  for(const p of paragraphs){
    if(!/mso-list\s*:/i.test(p.getAttribute('style')||'')&&!/MsoList/i.test(p.className))continue
    const marker=p.querySelector('span[style*="mso-list:Ignore" i]')
    const prefix=(marker||p).textContent.trimStart().match(/^([•·●○▪–-]|\d+[.)])[\s\u00a0]*/u)
    if(!prefix)continue
    const type=/^\d/.test(prefix[1])?'ol':'ul'
    if(marker)marker.remove()
    else if(p.firstChild?.nodeType===3)p.firstChild.data=p.firstChild.data.trimStart().slice(prefix[0].length)
    else continue
    if(!list||list!==p.previousElementSibling||list.localName!==type){list=inert.createElement(type);p.before(list)}
    const item=inert.createElement('li')
    item.append(...p.childNodes)
    list.append(item)
    p.remove()
  }
  const base=options.compatibility?.format==='rich-html'&&!options.compatibility.extended
  const captions=new Map(),embeds=new Map()
  // Keep the address as an inert card. Never mount provider code or accept
  // editor-private data attributes from clipboard HTML.
  for(const item of root.querySelectorAll('oembed')){
    const figure=item.parentElement,url=item.getAttribute('url')
    if(!figure?.matches('figure.media')||figure.childElementCount!==1||figure.textContent.trim()||
       item.firstChild||!url?.startsWith('https://')||linkTarget(url)!==url)reject()
    embeds.set(figure,url)
    item.remove()
  }
  for(const table of root.querySelectorAll('table')){
    const rows=[...table.rows]
    if(!rows.length||table.querySelector('table'))reject()
    const figure=table.parentElement
    const legend=figure?.matches('figure.table')&&figure.querySelector(':scope > figcaption')
    if(legend&&table.caption)reject()
    const caption=table.caption||legend
    if(caption){
      if(caption.querySelector('*'))loss=true
      captions.set(table,caption.textContent)
      caption.remove()
    }
    const body=inert.createElement('tbody')
    body.append(...rows)
    table.replaceChildren(body)
  }
  for(const n of [...root.querySelectorAll('*')].reverse()){
    const tag=n.localName,style=n.style
    const docsWrapper=tag==='b'&&n.id.startsWith('docs-internal-guid-')
    if(!n.matches('b,i,strong,em,s,u,del,code,pre,sub,sup,a,div,p,span,br,hr,blockquote,h1,h2,h3,h4,h5,h6,ul,ol,li,table,tbody,tr,th,td,figure,font'))loss=true
    const href=n.getAttribute('href'),span=n.getAttribute('colspan'),rows=n.getAttribute('rowspan')
    const start=n.getAttribute('start'),reversed=n.hasAttribute('reversed')
    const align=style.textAlign||n.getAttribute('align')
    const marks=[]
    if(/^(bold|[6-9]00)$/.test(style.fontWeight))marks.push(['strong'])
    if(style.fontStyle==='italic')marks.push(['i'])
    if(style.textDecorationLine.includes('underline'))marks.push(['u'])
    if(style.textDecorationLine.includes('line-through'))marks.push(['s'])
    const font=(style.fontFamily||n.getAttribute('face')||'').split(',')[0].trim().replace(/^['"]|['"]$/g,'')
    if(family.test(font))marks.push(['span','font',font])
    const size=style.fontSize
    if(/^[\d.]+(px|pt)$/.test(size)){
      const px=parseFloat(size)*(size.endsWith('pt')?4/3:1)
      if(px>=8&&px<=144)marks.push(['span','size',Math.round(px*100)/100])
    }
    for(const [prop,key] of [['color','color'],['background-color','highlight']]){
      const raw=style.getPropertyValue(prop)||n.getAttribute(key)
      if(raw)try{marks.push(['span',key,styleMarks(prop+':'+raw)[0].attrs.value])}catch{loss=true}
    }
    if([...style].some(k=>!/^font-|^text-|^(background-color|color)$/.test(k)))loss=true
    for(const a of [...n.attributes])n.removeAttribute(a.name)
    if(embeds.has(n)){
      n.dataset.qtEmbed=embeds.get(n)
      continue
    }
    if(tag==='ol'){
      if(start!==null){
        if(!base&&/^[1-9]\d{0,6}$/.test(start))n.setAttribute('start',start)
        else loss=true
      }
      if(reversed){
        if(base)loss=true
        else n.setAttribute('reversed','')
      }
    }
    if(captions.has(n))n.dataset.qt=JSON.stringify({caption:captions.get(n)})
    if(tag==='a'&&href)n.setAttribute('href',href)
    if(['td','th'].includes(tag)){
      if(span)n.setAttribute('colspan',span)
      if(rows)n.setAttribute('rowspan',rows)
    }
    const block=n.querySelector('p,table,ul,ol,div,h1,h2,h3,h4,h5,h6,blockquote')
    if(!block)for(const [type,key,value] of marks){
      if(base&&!['i','strong'].includes(type)){loss=true;continue}
      const wrap=inert.createElement(type)
      if(key)wrap.setAttribute('data-qt-'+key,value)
      wrap.append(...n.childNodes)
      n.append(wrap)
    }
    let target=n
    if(tag==='div'&&!block||options.compatibility?.format==='rich-html'&&/^h[156]$/.test(tag)){
      target=inert.createElement(tag==='div'?'p':tag==='h1'?'h2':'h4')
      target.append(...n.childNodes)
      n.replaceWith(target)
      if(tag!=='div')loss=true
    }else if(docsWrapper||['span','font','div','o:p','colgroup','col'].includes(tag)||base&&n.matches('u,s,del,sup,sub,code')){
      n.replaceWith(...n.childNodes)
      if(base&&!docsWrapper)loss=true
    }
    if(align&&/^(left|right|center|justify)$/.test(align)){
      if(!base&&target.matches('p,h1,h2,h3,h4,h5,h6'))target.dataset.qt=JSON.stringify({align})
      else loss=true
    }
  }
  const doc=DOMParser.fromSchema(schema).parse(root,{preserveWhitespace:true})
  doc.check()
  doc.descendants(n=>{if(n.type===schema.nodes.table&&boundedTableMap(n).problems)reject()})
  let cards=0
  doc.descendants(n=>{if(n.type===schema.nodes.savedEmbed)cards++})
  if(cards!==embeds.size||!doc.textContent&&!cards&&raw.trim())reject()
  return {doc,loss}
}
