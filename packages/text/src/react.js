import {createElement, useLayoutEffect, useRef, useImperativeHandle} from 'react'
import {createEditor} from './editor.js'

// A new React key starts a fresh document. A settings change only updates
// presentation. External value replacements reset history inside the engine.
export function QuillenText({ref,options = {},settings,value,onChange,onDocumentChange,onConfigChange,onFocus,onBlur,onKeyDown,className}) {
  const host = useRef(null), instance = useRef(null)
  const handlers = useRef({})
  useLayoutEffect(() => {
    handlers.current = {onChange,onDocumentChange,onConfigChange,onFocus,onBlur,onKeyDown}
  })
  useLayoutEffect(() => {
    const callbacks = Object.fromEntries(Object.keys(handlers.current).map(name =>
      [name,(...args) => handlers.current[name]?.(...args)]))
    const editor = createEditor(host.current,{...options,...callbacks,value:value ?? options.value,onDocumentChange:v=>(handlers.current.onDocumentChange??options.onDocumentChange)?.(v)})
    instance.current = editor
    return () => {editor.destroy();instance.current = null}
  },[])
  useImperativeHandle(ref,()=>instance.current,[])
  useLayoutEffect(() => {
    if (value !== undefined && value !== instance.current.getValue()) instance.current.setValue(value)
  },[value])
  const next = JSON.stringify(settings)
  useLayoutEffect(() => {
    if (next) instance.current.configure(JSON.parse(next))
  },[next])
  return createElement('div',{ref:host,className})
}
