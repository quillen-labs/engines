// Host-owned asynchronous persistence. Coalesce queued edits and serialize saves.
export function autosave(options){
  if(!options)return null
  const {save,onStatus,delay=750}=options
  if(typeof save!=='function'||!Number.isFinite(delay)||delay<0)throw Error('Invalid autosave configuration')
  let timer,pending,current,revision=0,controller=new AbortController()
  const status=state=>onStatus?.({state,revision})
  function reset(){
    clearTimeout(timer)
    controller.abort()
    controller=new AbortController()
    pending=current=null
    revision=0
  }
  async function flush(){
    clearTimeout(timer)
    if(current)return current
    if(!pending)return
    const {signal}=controller
    current=Promise.resolve().then(async()=>{
      while(!signal.aborted&&pending){
        const snapshot=pending,number=revision
        pending=null
        status('saving')
        try{
          await save(snapshot,{signal,revision:number})
        }catch(e){
          if(signal.aborted)return
          pending??=snapshot
          status('error')
          throw e
        }
      }
      if(!signal.aborted)status('saved')
    }).finally(()=>{if(!signal.aborted)current=null})
    return current
  }
  return {reset,flush,update(snapshot){
    pending=snapshot
    revision++
    clearTimeout(timer)
    timer=setTimeout(()=>flush().catch(()=>{}),delay)
    status('pending')
  }}
}
