import {icon} from './icons.js'
import {closeHistory} from 'prosemirror-history'

export function el(tag,cls='',text='') {
  const item=document.createElement(tag)
  item.className=cls
  if(text)item.textContent=text
  return item
}
export function button(text,action,id) {
  const b=el('button','',text)
  b.type='button'
  if (id) {
    b.innerHTML=icon(id)
    b.title=text
    b.setAttribute('aria-label',text)
    b.onmousedown=e=>e.preventDefault()
  }
  b.onclick=action
  return b
}
export function commit(view,tr) {
  view.dispatch(closeHistory(tr).scrollIntoView())
  view.dispatch(closeHistory(view.state.tr))
}

// Shared select-only and searchable listboxes. A native select can remain
// underneath to keep its form name, validity and existing change handlers.
let serial=0
export function picker(label,choices,value,change,options={}) {
  const box=el('div','qt-picker')
  const trigger=button('',toggle)
  trigger.setAttribute('aria-label',label)
  trigger.setAttribute('role','combobox')
  trigger.setAttribute('aria-haspopup','listbox')
  trigger.setAttribute('aria-expanded','false')
  trigger.title=label
  const list=el('div','qt-list')
  list.id='qt-list-'+(++serial)
  list.setAttribute('role','listbox')
  list.setAttribute('aria-label',label)
  trigger.setAttribute('aria-controls',list.id)
  const popup=el('div','qt-popup')
  popup.hidden=true
  const search=el('input')
  if(options.search) {
    search.type='search'
    search.placeholder='Search fonts'
    search.setAttribute('aria-label',search.placeholder)
    search.oninput=()=>{for(const entry of list.children)entry.hidden=!entry.textContent.toLowerCase().includes(search.value.toLowerCase());move(0)}
    popup.append(search)
  }
  popup.append(list)
  box.append(trigger,popup)
  let current,active
  const visible=()=>[...list.children].filter(x=>!x.hidden)
  function move(delta,edge) {
    const all=visible()
    if (!all.length)return
    active?.classList.remove('qt-hover')
    const index=Math.max(0,all.indexOf(active))
    active=all[edge??(index+delta+all.length)%all.length]
    active.classList.add('qt-hover')
    trigger.setAttribute('aria-activedescendant',active.id)
    if(!popup.hidden)active.scrollIntoView({block:'nearest'})
  }
  function close() {
    popup.hidden=true
    trigger.setAttribute('aria-expanded','false')
    trigger.removeAttribute('aria-activedescendant')
    box.closest('.qt-overflow')?.classList.remove('qt-overflow-picker')
  }
  function toggle() {
    if(!popup.hidden)return close()
    search.value=''
    for(const entry of list.children)entry.hidden=false
    active?.classList.remove('qt-hover')
    active=[...list.children].find(x=>x.dataset.value===current)
    popup.hidden=false
    trigger.setAttribute('aria-expanded','true')
    box.closest('.qt-overflow')?.classList.add('qt-overflow-picker')
    const r=trigger.getBoundingClientRect()
    const above=innerHeight-r.bottom<240 && r.top>innerHeight-r.bottom
    popup.style.maxHeight=Math.max(90,Math.min(330,(above?r.top:innerHeight-r.bottom)-12))+'px'
    popup.style.inset='auto'
    popup.style.left=Math.max(6,Math.min(innerWidth-popup.offsetWidth-6,r.left))+'px'
    if(above)popup.style.bottom=innerHeight-r.top+4+'px'
    else popup.style.top=r.bottom+4+'px'
    move(0)
    if(options.search)search.focus()
  }
  function select(v) {
    close()
    trigger.focus({preventScroll:true})
    box.set(v)
    change(v)
  }
  for(const [v,title] of Object.entries(choices)) {
    const item=el('div','qt-option',title)
    item.setAttribute('role','option')
    item.dataset.value=v
    item.id=list.id+'-'+list.childElementCount
    if(options.search && v)item.style.fontFamily='"'+title+'"'
    if(/^h[1-6]$/.test(v)||v==='title') {item.style.fontWeight='700';item.style.fontSize=(v==='title'?21:20-Number(v[1]))+'px'}
    if(v==='pre')item.style.fontFamily='monospace'
    item.onmousedown=e=>e.preventDefault()
    item.onclick=()=>select(v)
    list.append(item)
  }
  box.set=v=>{
    if(current===String(v))return
    current=String(v)
    trigger.textContent=choices[v]||(label==='Font size'&&/^s[0-9]/.test(v)?v.slice(1)+' px':String(v||label))
    trigger.insertAdjacentHTML('beforeend',icon('down'))
    for(const entry of list.children)entry.setAttribute('aria-selected',String(entry.dataset.value===current))
  }
  box.set(value)
  box.trigger=trigger
  box.onfocusout=e=>{if(!box.contains(e.relatedTarget))close()}
  box.onkeydown=e=>{
    const k=e.key
    if(!popup.hidden && k!=='Tab')e.stopPropagation()
    if(!['ArrowDown','ArrowUp','Home','End','Enter','Escape',' '].includes(k)|| (e.target===search && k===' '))return
    if(popup.hidden && !['ArrowUp','ArrowDown','Enter',' '].includes(k))return
    e.preventDefault();e.stopPropagation()
    if(k==='Escape'){close();trigger.focus()}
    else if(popup.hidden)toggle()
    else if(k==='Enter'||k===' '){if(active&&!active.hidden)select(active.dataset.value)}
    else move(k==='ArrowDown'?1:-1,k==='Home'?0:k==='End'?visible().length-1:undefined)
  }
  return box
}

export function popupForm(root,title,apply,done='Apply') {
  const dialog=el('dialog','qt-dialog qt-form')
  dialog.setAttribute('aria-label',title)
  const form=el('form'), head=el('div','qt-head'), body=el('div','qt-body'), footer=el('div','qt-actions')
  const expand=button('Maximize',()=>{
    const large=dialog.classList.toggle('qt-max')
    expand.title=large?'Restore size':'Maximize'
    expand.setAttribute('aria-label',expand.title)
    expand.innerHTML=icon(large?'restore':'maximize')
  },'maximize')
  head.append(el('strong','',title),expand,button('Close',()=>dialog.close(),'close'))
  const error=el('p','qt-error')
  error.setAttribute('role','alert')
  const submit=el('button','qt-primary',done)
  submit.type='submit'
  footer.append(button('Cancel',()=>dialog.close()),submit)
  form.append(head,body,error,footer)
  dialog.append(form)
  root.append(dialog)
  const fields={},values=()=>Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,f.type==='checkbox'?f.checked:f.type==='number'||f.type==='range'?f.value===''?null:f.valueAsNumber:f.type==='file'?f.files[0]:f.value]))
  function field(key,label,type='text',value='',props={}) {
    const wrap=el('div','qt-row'),id='qt-f-'+(++serial)
    const caption=el('label','',label)
    caption.htmlFor=id
    wrap.append(caption)
    const select=typeof type==='object'
    const input=el(select?'select':type==='textarea'?'textarea':'input')
    input.id=id
    input.name=key
    if(select)for(const [v,t] of Object.entries(type))input.add(new Option(t,v))
    else if(type!=='textarea') input.type=type
    if(type==='checkbox')input.checked=!!value
    else if(type!=='file')input.value=value??''
    Object.assign(input,props)
    fields[key]=input
    wrap.append(input)
    if(select) {
      input.hidden=true
      const pick=picker(label,type,value,v=>{input.value=v;input.dispatchEvent(new Event('input',{bubbles:true}))})
      pick.trigger.id=id+'-button'
      caption.htmlFor=pick.trigger.id
      input.showValue=()=>pick.set(input.value)
      wrap.append(pick)
    }
    if(type==='file'){
      input.hidden=true
      const choose=button('Browse…',()=>input.click())
      choose.id=id+'-button'
      caption.htmlFor=choose.id
      const name=el('span','qt-filename','No file chosen')
      choose.setAttribute('aria-label',label)
      input.addEventListener('change',()=>{name.textContent=input.files[0]?.name||'No file chosen'})
      wrap.append(choose,name)
    }
    if(type==='checkbox')wrap.classList.add('qt-check')
    body.append(wrap)
    return input
  }
  let restored=false
  function restoreFocus(){
    if(restored||!root.isConnected||root.querySelector('dialog[open]'))return
    restored=true
    root.querySelector('.ProseMirror')?.focus({preventScroll:true})
  }
  dialog.onclose=()=>{dialog.remove();restoreFocus()}
  form.onsubmit=async e=>{
    e.preventDefault()
    submit.disabled=true
    error.textContent=''
    try {
      if(await apply(values(),dialog)!==false){
        dialog.close()
        restoreFocus()
      }
    }
    catch(err){error.textContent=err.message||'Unable to apply this change.'}
    finally{submit.disabled=false}
  }

  return {dialog,body,form,footer,error,field,fields,values,submit,show(){dialog.showModal()}}
}

export function responsiveBar(bar,title) {
  const main=el('div','qt-main'), extra=el('div','qt-overflow')
  let items=[],limit=0
  const more=button('More '+title.toLowerCase(),()=>open(extra.hidden),'more')
  more.className='qt-more'
  function open(on) {
    extra.hidden=!on
    more.setAttribute('aria-expanded',String(on))
    if(on)extra.querySelector('button:enabled')?.focus({preventScroll:true})
  }
  open(false)
  bar.replaceChildren(main,more,extra)
  bar.setAttribute('role','toolbar')
  bar.setAttribute('aria-label',title)
  function layout() {
    if (!bar.clientWidth)return
    // Moving a focused control between parents clears focus in WebKit.
    // Only return overflow items to the main row for measurement.
    const focused=bar.contains(document.activeElement)?document.activeElement:null
    if(extra.childElementCount)main.append(...extra.children)
    if(bar.closest('.qt-side .qt-toolbox')){
      more.hidden=true
      open(false)
      tab()
      return
    }
    const style=getComputedStyle(bar)
    const width=bar.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)-3
    more.hidden=false
    const gap=parseFloat(getComputedStyle(main).columnGap)||3
    const sizes=items.map(x=>x.offsetWidth+gap)
    let sum=sizes.reduce((a,b)=>a+b,0)
    limit=items.length
    if(sum>width)while(limit>0 && sum+more.offsetWidth+6>width)sum-=sizes[--limit]
    while(limit&&items[limit-1].tagName==='SPAN')limit--
    more.hidden=limit===items.length
    extra.append(...items.slice(limit))
    if(more.hidden)open(false)
    if(focused&&document.activeElement!==focused){
      const target=focused.closest('[hidden]')?more:focused
      if(!target.hidden)target.focus({preventScroll:true})
    }
    tab()
  }
  const enabled=()=>[...bar.querySelectorAll('button:enabled')].filter(x=>!x.closest('[hidden],.qt-trim'))
  function tab(){
    const a=enabled()
    for(const b of bar.querySelectorAll('button'))b.tabIndex=-1
    if(a.length)a[a.includes(document.activeElement)?a.indexOf(document.activeElement):0].tabIndex=0
  }
  bar.onkeydown=e=>{
    if(e.key==='Escape'){open(false);more.focus();return}
    const vertical=bar.closest('.qt-side .qt-toolbox')
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)&&!(vertical&&['ArrowDown','ArrowUp'].includes(e.key)))return
    const a=enabled(),i=a.indexOf(document.activeElement)
    e.preventDefault()
    a[e.key==='Home'?0:e.key==='End'?a.length-1:(i+(['ArrowRight','ArrowDown'].includes(e.key)?1:-1)+a.length)%a.length]?.focus()
    tab()
  }
  bar.onfocusout=e=>{if(!bar.contains(e.relatedTarget))open(false)}
  bar.addEventListener('click',e=>{if(extra.contains(e.target)&&!e.target.closest('.qt-picker'))open(false)})
  bar.addEventListener('keydown',e=>{if(e.key==='Escape')bar.closest('.qt')?.querySelector('.ProseMirror')?.focus()})
  let frame
  const observer=new ResizeObserver(()=>{
    if(bar.clientWidth===bar._last||frame)return
    frame=requestAnimationFrame(()=>{
      frame=null
      if(bar.clientWidth===bar._last)return
      bar._last=bar.clientWidth
      layout()
    })
  })
  observer.observe(bar)
  return {set(list){open(false);main.replaceChildren();extra.replaceChildren();items=list;main.append(...list);layout()},layout,tab,destroy(){observer.disconnect();cancelAnimationFrame(frame)}}
}
