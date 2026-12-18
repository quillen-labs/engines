import {schema} from './document.js'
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

// Explicit paste conversion only. Never run on a stored document.
export function officeFragment(raw){
  const template=document.createElement('template')
  template.innerHTML=raw
  const root=template.content
  if(root.querySelector('img,svg,video,audio,object,iframe,embed,canvas,math,script,form,input,[data-dv-footnote]'))
    throw Error('This paste contains objects or references. Insert those separately.')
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
    if(!list||list!==p.previousElementSibling||list.localName!==type){list=document.createElement(type);p.before(list)}
    const item=document.createElement('li')
    item.append(...p.childNodes)
    list.append(item)
    p.remove()
  }
  for(const n of [...root.querySelectorAll('*')].reverse()){
    const tag=n.localName
    const bold=/^(bold|[6-9]00)$/.test(n.style?.fontWeight),italic=n.style?.fontStyle==='italic'
    const href=n.getAttribute('href'),span=n.getAttribute('colspan'),rows=n.getAttribute('rowspan')
    for(const a of [...n.attributes])n.removeAttribute(a.name)
    if(tag==='a'&&href)n.setAttribute('href',href)
    if(['td','th'].includes(tag)){
      if(span)n.setAttribute('colspan',span)
      if(rows)n.setAttribute('rowspan',rows)
    }
    if(['span','font','p','div'].includes(tag)){
      for(const type of [...(bold?['strong']:[]),...(italic?['i']:[])]){
        const wrap=document.createElement(type)
        wrap.append(...n.childNodes)
        n.append(wrap)
      }
    }
    if(tag==='div'&&!n.querySelector('p,table,ul,ol,div,h1,h2,h3,h4,h5,h6')){
      const p=document.createElement('p');p.append(...n.childNodes);n.replaceWith(p)
    }else if(['span','font','div','o:p','colgroup','col'].includes(tag))n.replaceWith(...n.childNodes)
  }
  if(!root.querySelector('p,ol,ul,table,blockquote,h1,h2,h3,h4,h5,h6')){
    const p=document.createElement('p');p.append(...root.childNodes);root.append(p)
  }
  return template.innerHTML
}
