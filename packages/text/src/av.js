import {NodeSelection} from 'prosemirror-state'
import {el,button,popupForm,commit} from './ui.js'
import {imageData,fileData,validImage} from './images.js'
import {clean} from './formats.js'

const remote=s=>typeof s==='string' && /^https:\/\/[^\s]+$/i.test(s) && URL.canParse(s)
const asset=s=>typeof s==='string' && /^asset:[\w.-]+$/.test(s)
const text=s=>typeof s==='string'
const rules={title:text,caption:text,description:text,transcript:text,poster:validImage,track:s=>/^data:text\/vtt;base64,[a-z0-9+/=]+$/i.test(s),language:s=>/^[a-zA-Z-]{2,20}$/.test(s),width:[1,100],height:[0,4096],align:['left','center','right']}
function valid(src,kind){return remote(src)||asset(src)||typeof src==='string'&&src.startsWith('data:'+kind+'/')&&/^data:(audio|video)\/[\w.+-]+;base64,[a-z0-9+/=]+$/i.test(src)}
export const mediaSpec={
  group:'block',atom:true,draggable:true,attrs:{src:{},kind:{},options:{default:{}}},
  parseDOM:[{tag:'figure[data-qt-media]',getAttrs(el){
    const {qtMedia:kind,source:src,options}=el.dataset
    if(!['audio','video'].includes(kind)||!valid(src,kind))return false
    try{return {kind,src,options:clean(JSON.parse(options),rules)}}catch{return false}
  }}],
  toDOM:({attrs:a})=>['figure',{'data-qt-media':a.kind,'data-source':a.src,'data-options':JSON.stringify(a.options)},['figcaption',a.options.title||a.kind]]
}
export function player(a,adapter,controls,exported=false) {
  const {kind,src,options:o}=a
  const dom=el('figure','qt-media')
  dom.contentEditable='false'
  Object.assign(dom.style,{width:(o.width||100)+'%',marginLeft:o.align==='left'?'0':'auto',marginRight:o.align==='right'?'0':'auto'})
  const control=el(kind)
  control.controls=true
  control.preload='metadata'
  control.setAttribute('aria-label',o.title||kind)
  control.style.width='100%'
  if(o.height)control.style.height=o.height+'px'
  if(o.poster)control.poster=o.poster
  if(kind==='video')control.playsInline=true
  if(o.title)dom.append(el('strong','',o.title))
  const status=el('p','qt-error')
  status.setAttribute('role','status')
  control.onerror=()=>{status.textContent='Cannot play this file. Check its address and codec.'}
  if(o.track){
    const track=el('track')
    Object.assign(track,{kind:'subtitles',src:o.track,label:o.language||'Subtitles',srclang:o.language||'en',default:true})
    control.append(track)
  }
  dom.append(control,status)
  let disposed=false,revoke
  function load(url){
    if(disposed)return
    if(url instanceof Blob){const ref=URL.createObjectURL(url);revoke=()=>URL.revokeObjectURL(ref);url=ref}
    if(!valid(url,kind)&&!String(url).startsWith('blob:'))throw Error()
    control.src=url
  }
  if(remote(src)){
    if(exported){control.preload='none';control.src=src}
    else{
      control.hidden=true
      const start=button('Load '+kind+' from '+new URL(src).hostname,()=>{start.remove();control.hidden=false;load(src)})
      dom.insertBefore(start,control)
    }
  }else if(asset(src)){
    control.hidden=true
    const start=button('Load stored '+kind,async()=>{
      try{load(await adapter?.resolve?.(src));start.remove();control.hidden=false}
      catch{status.textContent='Stored media is unavailable.'}
    })
    dom.append(start)
  }else load(src)
  if(!exported){
    const actions=el('div','qt-player-actions')
    if(controls.includes('speed'))actions.append(button('1×',e=>{
      const rates=[0.5,0.75,1,1.25,1.5,2]
      control.playbackRate=rates[(rates.indexOf(control.playbackRate)+1)%rates.length]
      e.currentTarget.textContent=control.playbackRate+'×'
    }))
    if(kind==='video'&&controls.includes('fullscreen')&&control.requestFullscreen)actions.append(button('Fullscreen video',()=>control.requestFullscreen().catch(()=>{status.textContent='Fullscreen is unavailable.'})))
    if(controls.includes('download'))actions.append(button('Download '+kind,async()=>{
      try{
        const anchor=el('a')
        if(asset(src)&&!control.src)load(await adapter?.resolve?.(src))
        anchor.href=remote(src)?src:control.src
        anchor.rel='noopener noreferrer'
        anchor.target='_blank'
        anchor.download=o.title||kind
        anchor.click()
      }catch{status.textContent='Download unavailable.'}
    }))
    if(controls.includes('speed'))actions.firstChild.setAttribute('aria-label','Playback speed')
    dom.append(actions)
  }
  if(o.caption)dom.append(el('figcaption','',o.caption))
  if(o.description)dom.append(el('p','',o.description))
  if(o.transcript){
    const details=el('details')
    details.append(el('summary','','Transcript'),el('p','',o.transcript))
    dom.append(details)
  }
  return {dom,stopEvent:e=>!!e.target.closest('button,audio,video,details'),ignoreMutation:()=>true,destroy(){disposed=true;control.pause();revoke?.()}}
}

export function mediaDialog(api,kind) {
  const {view,root,config,options}=api,state=view.state
  const old=state.selection.node?.type.name==='media'&&state.selection.node.attrs.kind===kind?state.selection.node.attrs:null
  const controls=config().mediaControls,limit=config().mediaLimitMB,initial=old?.options||{}
  const ui=popupForm(root,(old?'Edit ':'Insert ')+kind,async(v,dialog)=>{
    let src=old?.src
    const {file,url,subtitles,poster,...props}=v
    if(file&&url)throw Error('Choose a local file or a link.')
    if(file){
      if(file.size>limit*1024*1024)throw Error('Choose a file up to '+limit+' MB.')
      const probe=document.createElement(kind)
      if(!file.type.startsWith(kind+'/')||!probe.canPlayType(file.type))throw Error('This browser cannot play this file type.')
      const obj=URL.createObjectURL(file)
      try {
        await new Promise((ok,fail)=>{
          const timer=setTimeout(()=>fail(Error('Media validation timed out.')),10000)
          probe.onloadedmetadata=()=>{clearTimeout(timer);ok()}
          probe.onerror=()=>{clearTimeout(timer);fail(Error('Unreadable file or unsupported codec.'))}
          probe.src=obj
        })
      }finally{URL.revokeObjectURL(obj)}
      if(!dialog.open)return
      src=options.mediaAdapter?await options.mediaAdapter.store(file,{kind,signal:abort.signal}):await fileData(file,limit)
      if(options.mediaAdapter&&!asset(src))throw Error('Expected an asset: identifier from the storage adapter.')
    }else if(url){
      if(!remote(url))throw Error('Enter a direct HTTPS media address.')
      src=url
    }
    if(!src)throw Error('Choose a file or enter a direct media link.')
    if(poster)props.poster=await imageData(poster)
    if(subtitles){
      if(subtitles.size>1024*1024||!/^WEBVTT/.test(await subtitles.text()))throw Error('Choose a WebVTT subtitle file up to 1 MB.')
      props.track=await fileData(new Blob([subtitles],{type:'text/vtt'}),1)
    }
    const attrs={src,kind,options:clean({...initial,...props},rules)}
    if(!dialog.open||view.state.doc!==state.doc||!view.editable)return
    const node=state.schema.nodes.media.create(attrs)
    const tr=state.tr.replaceSelectionWith(node)
    if(tr.doc.lastChild===node)tr.insert(tr.doc.content.size,state.schema.nodes.paragraph.create())
    tr.doc.descendants((child,pos)=>{if(child===node)tr.setSelection(NodeSelection.create(tr.doc,pos))})
    commit(view,tr)
  },old?'Apply':'Insert '+kind)
  const abort=new AbortController()
  ui.dialog.addEventListener('close',()=>abort.abort())
  const f=(id,label,type='text',fallback='',extra={})=>controls.includes(id)?ui.field(id,label,type,initial[id]??fallback,extra):null
  if(!old||controls.includes('replace')){
    f('file',kind==='audio'?'Audio file':'Video file','file','',{accept:kind+'/*'})
    f('url','Direct HTTPS link','url',remote(old?.src)?old.src:'')
    if(ui.fields.file)ui.fields.file.onchange=()=>{if(ui.fields.url)ui.fields.url.value=''}
    ui.body.append(el('small','','Local limit '+limit+' MB. Online sources load only on request.'))
  }
  f('title','Title')
  f('caption','Caption')
  f('width','Width (%)','number',100,{min:1,max:100,required:true})
  f('align','Alignment',{left:'Left',center:'Center',right:'Right'},'center')
  if(kind==='video'){
    f('height','Height (px, 0 for automatic)','number',0,{min:0,max:4096,required:true})
    if(controls.includes('poster'))ui.field('poster','Poster image','file','',{accept:'image/png,image/jpeg,image/webp'})
    if(controls.includes('subtitles')){
      ui.field('subtitles','Subtitles (.vtt)','file','',{accept:'.vtt'})
      ui.field('language','Subtitle language','text',initial.language||'en')
    }
  }
  f('description','Description','textarea')
  f('transcript','Transcript','textarea')
  ui.show()
}
