// Shared by the native React fields and the editor. No rich editor dependencies.
export function copyAction(field,action,status,getText,signal,messages={}){
  let timer,pending
  function reset(){
    if(!pending&&!status.firstChild)return
    clearTimeout(timer)
    pending=null
    action.removeAttribute('aria-busy')
    status.textContent=''
  }
  signal.addEventListener('abort',reset,{once:true})
  function report(message){
    if(signal.aborted)return
    clearTimeout(timer)
    status.textContent=message
    timer=setTimeout(()=>{status.textContent=''},2600)
  }
  async function copyAllText(){
    if(signal.aborted||pending||action.matches(':disabled')||field.matches(':disabled')||
       field.type==='password'||field.closest('[inert]'))return false
    const text=getText()
    if(!text){report(messages.empty??'Nothing to copy');return false}
    const request=pending={}
    action.setAttribute('aria-busy','true')
    clearTimeout(timer)
    status.textContent=''
    try{
      const clipboard=field.ownerDocument.defaultView.navigator.clipboard
      if(!clipboard?.writeText){report(messages.unavailable??'Clipboard unavailable');return false}
      await clipboard.writeText(text)
      if(pending===request)report(messages.copied??'Copied')
      return true
    }catch{
      if(pending===request)report(messages.failed??'Could not copy')
      return false
    }finally{
      if(pending===request){
        pending=null
        action.removeAttribute('aria-busy')
      }
    }
  }
  return {copyAllText,reset}
}

// Standalone controls stay in the tab order. Pointer events pass through
// while hidden, including the first tap directly beneath the button.
export function copyOverlay(host,field,action,copy,signal){
  let hover=false,touch=false,tapping=false,timer
  const doc=field.ownerDocument
  function render(){
    const visible=!action.matches(':disabled')&&(hover||touch||action===action.getRootNode().activeElement)
    action.style.opacity=visible?'':'0'
    action.style.pointerEvents=visible?'':'none'
  }
  function stopTouch(){
    clearTimeout(timer)
    touch=false
    doc.removeEventListener('pointerdown',outside,true)
    doc.removeEventListener('focusin',outside,true)
  }
  function hide(){
    copy.reset()
    if(!hover&&!touch&&!tapping)return
    hover=tapping=false
    stopTouch()
    render()
  }
  function outside(e){
    if(!e.composedPath().includes(host))hide()
  }
  function enter(e){
    if(e.pointerType!=='mouse'||e.buttons||hover)return
    stopTouch()
    hover=true
    render()
  }
  const opts={signal}
  host.addEventListener('pointerenter',enter,opts)
  host.addEventListener('pointermove',enter,opts)
  host.addEventListener('pointerleave',e=>{
    if(e.pointerType==='mouse'&&hover){hover=false;render()}
  },opts)
  host.addEventListener('pointerdown',e=>{
    tapping=e.pointerType==='touch'||e.pointerType==='pen'
  },{signal,capture:true})
  host.addEventListener('pointercancel',()=>{tapping=false},opts)
  // Wait until the browser has dispatched the field click and set its caret.
  host.addEventListener('click',()=>{
    if(!tapping||action.disabled)return
    tapping=hover=false
    stopTouch()
    touch=true
    render()
    timer=setTimeout(()=>{stopTouch();render()},2600)
    doc.addEventListener('pointerdown',outside,true)
    doc.addEventListener('focusin',outside,true)
  },{signal,capture:true})
  for(const name of ['beforeinput','input','compositionstart'])field.addEventListener(name,hide,opts)
  field.addEventListener('keydown',e=>{
    if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&(e.key.length===1||['Enter','Backspace','Delete'].includes(e.key)))hide()
  },opts)
  action.addEventListener('focus',render,opts)
  action.addEventListener('blur',render,opts)
  signal.addEventListener('abort',()=>{
    stopTouch()
    action.style.opacity=action.style.pointerEvents=''
  },{once:true})
  render()
}
