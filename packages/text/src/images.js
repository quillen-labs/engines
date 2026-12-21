import {captionDOM,fillCaption} from './captions.js'
import {NodeSelection} from 'prosemirror-state'
import {el,button,popupForm,commit} from './ui.js'
import {readOptions,encoded,color,clean} from './formats.js'

const vault=/^(?:dvimg:\/\/[\w-]+\/[\w-]+|asset:[\w.-]+)$/
export const validImage=v=>typeof v==='string' && (vault.test(v)||/^data:image\/(png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(v))
const sides={left:' image-style-align-left',center:'',right:' image-style-align-right'}
const properties={position:['block','inline','left','right'],unit:['%','px','original'],height:[0,8192],rotate:[0,360],crop:[0,45],x:[0,100],y:[0,100],shadow:['none','soft','strong'],radius:[0,500],border:[0,30],borderColor:color,borderStyle:['solid','dotted','dashed','double'],margin:[0,160],wrapGap:[0,160],decorative:v=>typeof v==='boolean',locked:v=>typeof v==='boolean'}
export const backgroundRules={src:validImage,scale:['cover','contain','auto'],position:['center','top','bottom','left','right'],opacity:[0,100]}
export function readBackground(raw){
  if(!raw)return null
  const bg=clean(JSON.parse(raw),backgroundRules)
  if(!bg.src)throw Error('Unsupported draft background')
  return bg
}
export function paintBackground(node,bg) {
  node.style.backgroundImage=bg && !vault.test(bg.src)?'url("'+bg.src+'")':'none'
  node.style.backgroundSize=bg?.scale||'cover'
  node.style.backgroundPosition=bg?.position||'center'
  node.style.backgroundRepeat='no-repeat'
  node.style.opacity=(bg?.opacity??30)/100
}
export function imageSpec(inline) {
  const tag=inline?'span':'figure'
  return {group:inline?'inline':'block',inline,draggable:true,atom:true,
    attrs:{imageLink:{default:null},legacy:{default:null},src:{},alt:{default:null},caption:{default:''},captionRuns:{default:null},width:{default:100},align:{default:'center'},print:{default:null},effects:{default:null}},
    parseDOM:[{tag:tag+'.image',getAttrs(figure){
      const img=figure.querySelector(':scope > img')
      const src=img?.getAttribute('src')
      if(!validImage(src))return false
      const effects=readOptions(figure,properties)
      const width=Number(figure.dataset.width||100)
      if(!Number.isInteger(width)||width<1||width>(effects?.unit==='px'?8192:100))return false
      const align=['left','right'].find(key=>figure.classList.contains(sides[key].trim()))||'center'
      return {src,alt:img.getAttribute('alt'),width,align,caption:figure.querySelector('figcaption,.qt-caption')?.textContent||'',
        print:figure.getAttribute('data-dv-print-page')==='v1'?'v1':null,effects}
    }}],
    toDOM(node){
      const a=node.attrs
      const out=[tag,{class:'image'+sides[a.align],'data-width':a.width===100?null:a.width,'data-qt':encoded(a.effects),
        'data-dv-print-page':a.print},['img',{src:a.src,alt:a.alt}]]
      if(a.caption)out.push(inline?['span',{class:'qt-caption'},a.caption]:captionDOM('figcaption',node,a.caption))
      return out
    }}
}
function styleImage(img,a) {
  const fx=a.effects||{}
  img.alt=fx.decorative?'':a.alt||''
  const scale=100/(100-2*(fx.crop||0))
  Object.assign(img.style,{display:'block',maxWidth:'100%',width:fx.unit==='original'?'auto':'100%',
    height:fx.height&&!fx.locked?fx.height+'px':'auto',objectFit:'cover',transformOrigin:(fx.x??50)+'% '+(fx.y??50)+'%',
    transform:'scale('+scale+') rotate('+(fx.rotate||0)+'deg)'})
}
export function drawImage(a,node) {
  const fx=a.effects||{},inline=fx.position==='inline'
  const wrap=['left','right'].includes(fx.position)?fx.position:'none'
  const dom=el(inline?'span':'figure','image'+sides[a.align])
  dom.contentEditable='false'
  if(a.imageLink)dom.title='Linked image · '+a.imageLink
  if(a.print==='v1')dom.classList.add('print-illustration')
  const margin=(fx.margin??12)+'px'
  Object.assign(dom.style,{position:'relative',display:inline?'inline-block':'block',maxWidth:'100%',verticalAlign:'middle',
    width:fx.unit==='original'?'fit-content':a.width+(fx.unit||'%'),float:wrap,
    marginBlock:margin,marginLeft:wrap==='right'?(fx.wrapGap??16)+'px':inline||wrap==='left'||a.align==='left'?'0':'auto',
    marginRight:wrap==='left'?(fx.wrapGap??16)+'px':inline||wrap==='right'||a.align==='right'?'0':'auto',textAlign:'center'})
  if(inline&&a.legacy&&!a.legacy.style)dom.style.width=a.legacy.dimensions?.width?a.legacy.dimensions.width+'px':'auto'
  const frame=el('span','qt-frame')
  Object.assign(frame.style,{display:'block',overflow:'hidden',borderRadius:(fx.radius||0)+'px',border:(fx.border||0)+'px '+(fx.borderStyle||'solid')+' '+(fx.borderColor||'#444444'),
    boxShadow:fx.shadow==='strong'?'0 8px 18px #0006':fx.shadow==='soft'?'0 3px 12px #0003':'none'})
  dom.append(frame)
  if(vault.test(a.src))frame.append(el('span','qt-asset',a.alt||'Vault image · offline reference'))
  else{
    const img=new Image()
    img.src=a.src
    styleImage(img,a)
    frame.append(img)
  }
  if(a.caption){
    const label=el(inline?'span':'figcaption','qt-caption',a.caption)
    if(node?.attrs.captionRuns)fillCaption(label,node,a.caption)
    dom.append(label)
  }
  return dom
}
function attachAsset(dom,a,adapter){
  const host=dom.querySelector('.qt-asset')
  if(!host||!adapter)return
  const controller=new AbortController(),{signal}=controller
  let objectUrl,shown=host,version=0
  const status=el('span')
  status.setAttribute('role','status')
  const retry=button('Retry image',load)
  const buttons=el('span','qt-asset-actions')
  buttons.append(status,retry)
  dom.append(buttons)
  function release(){
    if(objectUrl)URL.revokeObjectURL(objectUrl)
    objectUrl=null
  }
  async function load(){
    const token=++version
    if(shown!==host){shown.replaceWith(host);shown=host}
    release()
    retry.hidden=true
    status.textContent='Loading image…'
    try{
      const data=await adapter.resolve(a.src,{signal})
      if(signal.aborted||token!==version)return
      const img=new Image()
      if(data instanceof Blob&&/^image\/(png|jpeg|webp)$/.test(data.type))img.src=objectUrl=URL.createObjectURL(data)
      else if(typeof data==='string'&&(data.startsWith('blob:')||validImage(data)&&data.startsWith('data:')))img.src=data
      else throw Error()
      await img.decode()
      if(signal.aborted||token!==version)return
      styleImage(img,a)
      host.replaceWith(img)
      shown=img
      status.textContent=''
    }catch{
      if(signal.aborted||token!==version)return
      release()
      status.textContent='Image unavailable. '
      retry.hidden=false
    }
  }
  if(adapter.viewFullSize)buttons.append(button('View full size',async()=>{
    try{await adapter.viewFullSize(a.src,{signal})}
    catch{if(!signal.aborted)status.textContent='Full image unavailable. '}
  }))
  if(adapter.resolve){buttons.addEventListener('qt-refresh',load,{signal});load()}
  else retry.hidden=true
  return ()=>{controller.abort();release()}
}
function legacyLayout(a){
  const pos=a.effects.position
  if(pos==='inline')return {classes:a.width===100?'':'image_resized',style:a.width===100?'':'width:'+a.width+'%',dimensions:a.legacy?.dimensions||{}}
  const side=['left','right'].includes(pos)?'align-'+pos:a.align==='center'?'':'block-align-'+a.align
  const width=a.width===100?'':'width:'+a.width+'%'
  return {classes:'image'+(width?' image_resized':'')+(side?' image-style-'+side:''),style:width,dimensions:a.legacy?.dimensions||{}}
}
export function imageView(config,adapter,ck) {
  return (node,view,getPos)=>{
    const dom=drawImage(node.attrs,node)
    const dispose=attachAsset(dom,node.attrs,adapter)
    const handle=button('Resize image',()=>{})
    handle.className='qt-handle'
    handle.setAttribute('aria-label','Resize image')
    handle.title='Drag to resize, or use the left and right arrow keys'
    handle.textContent=''
    handle.contentEditable='false'
    const resize=px=>{
      const pos=getPos()
      if(pos==null)return
      const data={...node.attrs,width:Math.max(1,Math.min(8192,Math.round(px))),effects:{...node.attrs.effects,unit:'px'}}
      if(ck){
        const parent=dom.parentElement,style=getComputedStyle(parent)
        const space=parent.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight)
        data.width=Math.min(100,Math.max(1,Math.round(px*100/Math.max(1,space))))
        data.effects.unit='%'
        data.legacy=legacyLayout(data)
      }
      const tr=view.state.tr.setNodeMarkup(pos,undefined,data)
      commit(view,tr.setSelection(NodeSelection.create(tr.doc,pos)))
    }
    const allowed=()=>view.editable&&config().imageControls.includes('width')&&config().features.image!==false
    handle.onpointerdown=e=>{
      if(!allowed())return
      e.preventDefault()
      handle.setPointerCapture(e.pointerId)
      const start=e.clientX,w=dom.offsetWidth,old=dom.style.width
      handle.onpointermove=ev=>{dom.style.width=Math.max(16,w+ev.clientX-start)+'px'}
      handle.onpointercancel=()=>{dom.style.width=old;handle.onpointermove=null}
      handle.onpointerup=()=>{handle.onpointermove=null;resize(dom.offsetWidth)}
    }
    handle.onkeydown=e=>{if(allowed()&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();resize(dom.offsetWidth+(e.key==='ArrowRight'?8:-8))}}
    if(!ck||node.type.name==='image')dom.append(handle)
    return {dom,stopEvent:e=>e.target===handle||!!e.target.closest('.qt-asset-actions'),ignoreMutation:()=>true,destroy:dispose}
  }
}
export async function fileData(file,limit=5) {
  if(file.size>limit*1024*1024)throw Error('Choose a file up to '+limit+' MB.')
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(Error('Unable to read this file.'))
    reader.readAsDataURL(file)
  })
}
export async function imageData(file) {
  if(!file||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('Choose a PNG, JPEG or WebP image.')
  const src=await fileData(file)
  const check=new Image()
  check.src=src
  try{await check.decode()}catch{throw Error('Unable to decode this image.')}
  return src
}
export function imageDialog(api,background=false) {
  const {root,view,config}=api
  const state=view.state,old=background?state.doc.attrs.background:state.selection.node?.attrs
  const fx=old?.effects||{},controls=config().imageControls
  const adapter=background?null:api.options.imageAdapter
  const abort=new AbortController()
  let src=old?.src,load,version=0,chosen
  const ui=popupForm(root,background?'Page background':'Image settings',async(v,dialog)=>{
    const pending=version
    if(load)await load
    if(pending!==version)return false
    if(!src)throw Error('Choose an image first.')
    if(!dialog.open || !view.editable || view.state.doc!==state.doc)return
    if(background)return commit(view,state.tr.setDocAttribute('background',{src,scale:v.scale,position:v.position,opacity:v.opacity}))
    const a=attributes(v)
    if(v.print!==undefined)a.print=v.print?'v1':null
    if(api.ck&&a.effects.position==='inline'&&(a.caption||a.print))throw Error('Use a block image to keep its caption or print setting.')
    if(v.imageLink!==undefined&&config().imageControls.includes('link')&&config().features.link!==false){
      if(v.imageLink&&!api.linkTarget(v.imageLink))throw Error('Enter a web, mail, telephone or fragment address.')
      a.imageLink=v.imageLink?api.linkTarget(v.imageLink):null
    }
    if(chosen&&adapter){
      if(!adapter.store)throw Error('Image storage is unavailable.')
      const token=version
      const ref=await adapter.store(chosen,{previous:old?.src,signal:abort.signal})
      if(!dialog.open||abort.signal.aborted||view.state.doc!==state.doc||!view.editable||token!==version)return false
      if(typeof ref!=='string'||!vault.test(ref))throw Error('Expected a durable image reference.')
      a.src=ref
    }
    if(api.ck){
      const pos=a.effects.position
      if(api.options.compatibility.extended&&(!old||a.align!==old.align||pos!==fx.position||a.width!==old.width))a.legacy=legacyLayout(a)
      if(chosen&&a.legacy)a.legacy={...a.legacy,dimensions:{}}
      if(!old&&pos==='inline')a.align='center'
    }
    const node=state.schema.nodes[a.effects.position==='inline'?'inlineImage':'image'].create(a)
    const tr=state.tr.replaceSelectionWith(node,false)
    if(tr.doc.lastChild===node)tr.insert(tr.doc.content.size,state.schema.nodes.paragraph.create())
    tr.doc.descendants((child,pos)=>{if(child===node)tr.setSelection(NodeSelection.create(tr.doc,pos))})
    commit(view,tr)
  },background?'Apply':old?'Apply image':'Insert image')
  ui.dialog.addEventListener('close',()=>abort.abort())
  const preview=el('div','qt-preview')
  ui.body.append(preview)
  const f=ui.field
  if(!old||controls.includes('replace')){
    const input=f('file',old?'Replace image':'Choose image','file','',{accept:'image/png,image/jpeg,image/webp'})
    input.onchange=()=>{
      const token=++version
      ui.error.textContent=''
      chosen=input.files[0]
      load=imageData(chosen).then(data=>{if(token===version){src=data;update()}})
      load.catch(e=>{if(token===version)ui.error.textContent=e.message})
    }
  }
  function attributes(v) {
    const effects={...fx}
    for(const k in properties)if(v[k]!=null)effects[k]=v[k]
    if(effects.unit==='%' && v.width>100)throw Error('Percentage width must be 100 or less.')
    return {...old,src,alt:v.alt??old?.alt??'',caption:v.caption??old?.caption??'',width:effects.unit==='original'?100:v.width??old?.width??100,align:v.align??old?.align??'center',effects}
  }
  if(background){
    f('scale','Scale',{cover:'Cover',contain:'Contain',auto:'Original'},old?.scale||'cover')
    f('position','Position',{center:'Center',top:'Top',bottom:'Bottom',left:'Left',right:'Right'},old?.position||'center')
    f('opacity','Opacity (%)','range',old?.opacity??30,{min:0,max:100})
    if(old)ui.footer.prepend(button('Remove background',()=>{commit(view,view.state.tr.setDocAttribute('background',null));ui.dialog.close()}))
  }else{
    const add=(id,...args)=>controls.includes(id)?f(id,...args):null
    add('alt','Alternative text','text',old?.alt||'')
    if(api.ck&&controls.includes('link')&&config().features.link!==false&&(api.options.compatibility.extended||fx.position==='inline'||old?.imageLink))f('imageLink','Image link','text',old?.imageLink||'',{placeholder:'https:// or #destination'})
    add('decorative','Decorative image','checkbox',fx.decorative)
    if(old?.captionRuns)ui.body.append(el('small','','Use Edit caption on the image toolbar to change formatted text and footnotes.'))
    else if(!api.ck||fx.position!=='inline')add('caption','Caption','text',old?.caption||'')
    add('print','Full print page','checkbox',old?.print==='v1')
    add('position','Position',{block:'Separate block',inline:'Inline',left:'Wrap left',right:'Wrap right'},fx.position||'block')
    add('align','Alignment',{left:'Left',center:'Center',right:'Right'},old?.align||'center')
    add('width','Width (%)','number',old?.width||100,{min:1,max:api.ck?100:8192,step:api.ck?'any':1,required:true})
    if(!api.ck&&controls.includes('width'))f('unit','Width unit',{'%':'Percent',px:'Pixels',original:'Original size'},fx.unit||'%')
    add('height','Height (px)','number',fx.height||0,{min:0,max:8192})
    if(controls.includes('height'))f('locked','Lock aspect ratio','checkbox',fx.locked??true)
    add('shadow','Shadow',{none:'None',soft:'Soft',strong:'Strong'},fx.shadow||'none')
    add('radius','Corner radius (px)','number',fx.radius||0,{min:0,max:500})
    add('border','Border width (px)','number',fx.border||0,{min:0,max:30})
    if(controls.includes('border')){
      f('borderColor','Border color','color',fx.borderColor||'#444444')
      f('borderStyle','Border style',{solid:'Solid',dashed:'Dashed',dotted:'Dotted',double:'Double'},fx.borderStyle||'solid')
    }
    add('margin','Vertical margin (px)','number',fx.margin??12,{min:0,max:160})
    add('wrapGap','Text gap (px)','number',fx.wrapGap??16,{min:0,max:160})
    add('rotate','Rotation (°)','number',fx.rotate||0,{min:0,max:360})
    add('crop','Crop from edges (%)','range',fx.crop||0,{min:0,max:45})
    if(controls.includes('crop'))for(const k of ['x','y'])f(k,'Crop focus '+k.toUpperCase(),'range',fx[k]??50,{min:0,max:100})
    if(!api.ck)ui.body.append(button('Reset appearance',()=>{
      for(const [k,value] of Object.entries({width:100,unit:'%',position:'block',align:'center',height:0,locked:true,shadow:'none',radius:0,border:0,margin:12,wrapGap:16,rotate:0,crop:0,x:50,y:50})){
        const field=ui.fields[k]
        if(field){if(field.type==='checkbox')field.checked=value;else field.value=value;field.showValue?.()}
      }
      update()
    }))
  }
  function update(){
    const v=ui.values()
    if(ui.fields.height)ui.fields.height.disabled=!!v.locked
    if(api.ck&&ui.fields.width){
      ui.fields.width.disabled=false
      ui.fields.width.max=100
      ui.fields.width.step='any'
      return previewImage(v)
    }
    if(ui.fields.width){
      ui.fields.width.disabled=v.unit==='original'
      ui.fields.width.max=v.unit==='%'?100:8192
      ui.fields.width.labels[0].textContent=v.unit==='px'?'Width (px)':'Width (%)'
    }
    previewImage(v)
  }
  function previewImage(v){
    preview.hidden=!src
    if(!src)return
    if(background)paintBackground(preview,{...v,src})
    else try{preview.replaceChildren(drawImage(attributes(v)))}catch{}
  }
  ui.form.oninput=update
  update()
  ui.show()
}
