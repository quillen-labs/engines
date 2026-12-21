import {createElement as h,forwardRef,useLayoutEffect,useRef} from 'react'
import {copyAction,copyOverlay} from './copy-action.js'

function CopyButton({disabled,label,messages,fullText}){
  const button=useRef(null)
  const copy=useRef(null)
  const {copied,empty,unavailable,failed}=messages||{}
  const draft=useRef(fullText)
  useLayoutEffect(()=>{
    draft.current=fullText
    copy.current?.reset()
  },[fullText])
  useLayoutEffect(()=>{
    const action=button.current
    const field=action.previousElementSibling,status=action.nextElementSibling
    const controller=new AbortController()
    copy.current=copyAction(field,action,status,()=>draft.current===undefined?field.value:draft.current,controller.signal,{copied,empty,unavailable,failed})
    copyOverlay(action.parentElement,field,action,copy.current,controller.signal)
    return ()=>{controller.abort();copy.current=null}
  },[copied,empty,unavailable,failed,disabled])
  return h('button',{ref:button,type:'button',className:'qt-native-copy',disabled,
    title:label,'aria-label':label,onMouseDown:event=>event.preventDefault(),
    onClick:event=>{event.stopPropagation();copy.current?.copyAllText()}},
    h('svg',{width:16,height:16,viewBox:'0 0 20 20',fill:'none',stroke:'currentColor',strokeWidth:1.5,'aria-hidden':true},
      h('rect',{x:7,y:7,width:10,height:11,rx:2}),
      h('path',{d:'M5 13H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1'})))
}

function nativeField(tag,name){
  const Field=forwardRef(function Field({allowCopy=true,copyLabel='Copy all text',copyMessages,fullText,wrapperClassName='',...props},ref){
    const type=String(props.type||'text').toLowerCase()
    const canCopy=allowCopy&&!props.hidden&&(tag==='textarea'||['text','email','tel','url','search'].includes(type))
    if(!canCopy)return h(tag,{...props,ref})
    return h('span',{className:('qt-native '+wrapperClassName).trim()},
      h(tag,{...props,ref}),
      h(CopyButton,{disabled:props.disabled,label:copyLabel,messages:copyMessages,fullText:tag==='textarea'?fullText:undefined}),
      h('span',{className:'qt-native-status',role:'status','aria-atomic':true}))
  })
  Field.displayName=name
  return Field
}

export const QuillenInput=nativeField('input','QuillenInput')
export const QuillenTextarea=nativeField('textarea','QuillenTextarea')
