import {autosave} from './autosave.js'
import {copyControl} from './clipboard.js'
import {extendedTools} from './conversion.js'
import {formatOf,compatibleTools,ckTableControls,ckImageControls,ckBlocks,inspectHTML} from './compat.js'
export {inspectHTML}
import {createEngine, labels} from './engine.js'
import {tableActions} from './tables.js'
import {metrics,defaults,validateLayout,fonts,blocks,paragraph,clean,check,color,family,imageFields,mediaFields,tableFields} from './formats.js'
export {fonts,blocks,imageFields,mediaFields,tableFields}
export const themeRules={accent:color,paper:color,ink:color,rule:color,radius:[0,28],spacing:[0,16],control:[30,60],shadow:['none','soft','strong'],uiFont:family,border:[0,4]}

export {exportHTML} from './export.js'
export const profiles = Object.freeze({
  standard:'undo redo | block font size | bold italic underline strike color highlight | link table image audio video | writingTools left center right justify paragraph firstLine hanging noIndent | bullets numbers outdent indent quote | sup sub code clear paint paste find background help fullscreen focus',
  compact:'bold italic link | bullets numbers | undo redo',
  proposal:'bold italic link | bullets numbers table | undo redo',
  manuscript:'undo redo writingTools | block | bold italic link | quote image',
  plain:'undo redo',
  bare:'',
})
export const tools = Object.freeze(labels)
export const contextTools = Object.freeze({...Object.fromEntries(Object.entries(tableActions).map(([id,[label]]) => [id,label])),
  editCaption:'Edit caption',editMedia:'Edit media',removeMedia:'Remove media',editImage:'Edit image',removeImage:'Remove image'})
const toolboxKeys=['toolbarPosition','toolbarVisible','toolbarSticky','toolbarExpanded','toolbarSettings']
const dynamic = [...toolboxKeys,'theme','fonts','blockStyles','paragraphDefaults','tableControls','mediaControls','mediaLimitMB','features','toolbar','layout','panels','contextTools','layoutControls','imageControls','readOnly','disabled','placeholder']
const nativeModes = ['input','textarea']
const isNative = mode => nativeModes.includes(mode)
const allModes = [...nativeModes,'plain','rich']
function validateList(list,available) {
  if (!Array.isArray(list) || list.some(id => !available.includes(id))) throw new Error('Unsupported option, tool or panel')
  return [...list]
}
export function resolveConfig(options = {}) {
  const {mode='rich',extensions={}} = options
  if (!allModes.includes(mode)) throw new Error('Unknown editor mode')
  const rich = mode === 'rich', native = isNative(mode)
  const ck=formatOf(options)==='rich-html'
  if(ck&&!rich)throw Error('Rich HTML compatibility requires rich mode')
  const preset = rich ? 'standard' : 'bare'
  let toolbar = options.toolbar ?? options.profile ?? preset
  const full=toolbar==='standard'||Array.isArray(toolbar)&&toolbar.join(' ')===profiles.standard
  const toolbarPosition=options.toolbarPosition??'top'
  if(!['top','left','right'].includes(toolbarPosition))throw Error('Unsupported toolbar position')
  for(const key of toolboxKeys.slice(1))if(options[key]!==undefined&&typeof options[key]!=='boolean')throw Error('Invalid '+key)
  if (toolbar === false) toolbar = []
  if (typeof toolbar === 'string') {
    if (!Object.hasOwn(profiles,toolbar)) throw new Error('Unknown toolbar')
    toolbar = profiles[toolbar].split(' ').filter(Boolean)
  }
  const migrate=id=>['revisions','officePaste'].includes(id)?[]:id==='characters'?['symbols','emoji']:[id]
  if(Array.isArray(toolbar))toolbar=toolbar.flatMap(migrate)
  for (const [id,extension] of Object.entries(extensions)) {
    if (!/^[a-z][a-z0-9_]*$/i.test(id) || id in tools || !extension?.label || typeof extension.command !== 'function')
      throw new Error('Invalid editor extension')
  }
  const commands = native ? [] : [...(rich ? Object.keys(tools) : ['undo','redo']), ...Object.keys(extensions), '|']
  const panels = rich ? ['stats','layout','image','table','media'] : ['stats','layout']
  for (const [id,renderer] of Object.entries(options.panelExtensions ?? {})) {
    if (!/^[a-z][a-z0-9_]*$/i.test(id) || panels.includes(id) || typeof renderer !== 'function')
      throw new Error('Invalid panel extension')
    panels.push(id)
  }
  const legacyFonts=[...fonts,'Georgia','Arial','Verdana','Garamond','Times New Roman','Courier New']
  const catalog=Array.isArray(options.fonts)&&options.fonts.join()===legacyFonts.join()?fonts:options.fonts??fonts
  if(!Array.isArray(catalog)||catalog.some(f=>!check(f,family)))throw Error('Invalid font list')
  const features=clean(Object.fromEntries(Object.entries(options.features||{}).flatMap(([k,v])=>migrate(k).map(id=>[id,v]))),Object.fromEntries([...commands,...Object.keys(contextTools)].map(k=>[k,v=>typeof v==='boolean'])))
  if(ck)for(const command of Object.keys(tools)){
    if(compatibleTools.has(command)||options.compatibility.extended&&extendedTools.includes(command))continue
    if(options.footnotes&&['note','review'].includes(command))continue
    features[command]=false
  }
  const restricted=(values,all,subset)=>validateList(values??all,all).filter(k=>!ck||subset.includes(k))
  const mediaLimitMB=options.mediaLimitMB??25
  if(!check(mediaLimitMB,[1,500]))throw Error('Unsupported media limit')
  const layout = {...options.layout}
  const allowed = Object.keys(metrics).filter(key => key !== 'gap' || !native)
  validateList(Object.keys(layout),allowed)
  validateLayout(layout)
  return {mode,features,mediaLimitMB,toolbarPosition,
    toolbarVisible:options.toolbarVisible??!!toolbar.length,
    toolbarSticky:toolbarPosition!=='top'||options.toolbarSticky!==false,
    toolbarExpanded:!!options.toolbarExpanded,toolbarSettings:options.toolbarSettings??full,theme:clean(options.theme||{},themeRules),fonts:[...new Set(catalog)],
    blockStyles:restricted(options.blockStyles,Object.keys(blocks),options.compatibility?.extended?[...ckBlocks,'pre']:ckBlocks),
    paragraphDefaults:clean(options.paragraphDefaults||{},{...paragraph,preset:[1,192],font:family}),
    tableControls:restricted(options.tableControls,tableFields,options.compatibility?.extended?[...ckTableControls,'caption','width','align','fill','padding','vertical','textAlign','border','clear']:ckTableControls),
    mediaControls:validateList(options.mediaControls??mediaFields,mediaFields),
    toolbar:validateList(toolbar,commands),layout,
    panels:validateList(options.panels ?? (rich ? ['table','image','media'] : []),panels),
    contextTools:validateList(options.contextTools ?? (rich ? Object.keys(contextTools) : []),rich ? Object.keys(contextTools) : []),
    imageControls:restricted(options.imageControls,ck?[...imageFields,'link']:imageFields,options.compatibility?.extended?[...ckImageControls,'align','position','width','print']:ckImageControls),
    layoutControls:validateList(options.layoutControls ?? allowed,allowed),
    readOnly:!!options.readOnly,disabled:!!options.disabled,placeholder:options.placeholder || ''}
}

function nativeField(root,options,changed) {
  const el = document.createElement(options.mode)
  if (options.mode === 'input') {
    const type = options.type ?? 'text'
    if (!['text','email','tel','url','search','password'].includes(type)) throw new Error('Unsupported input type')
    el.type = type
  } else el.rows = options.rows ?? 4
  el.className = 'qt-field'
  el.defaultValue = options.value ?? ''
  el.setAttribute('aria-label',options.label || 'Text')
  for (const key of ['id','name','required','minLength','maxLength','pattern','autocomplete','inputMode','spellcheck','dir']) {
    if (options[key] != null) el[key] = options[key]
  }
  el.oninput = () => changed(el.value)
  root.append(el)
  return {
    element:el, getText:() => el.value, getValue:() => el.value,
    setValue(value) { if (value !== el.value) el.value = value },
    configure({disabled,readOnly,placeholder}) { Object.assign(el,{disabled,readOnly,placeholder}) },
    focus:() => el.focus(), destroy() {el.oninput = null},
  }
}

export function createEditor(mount,options = {}) {
  if(options.footnotes!==undefined&&formatOf(options)!=='rich-html')throw Error('Paired footnotes require Rich HTML format')
  const saving=autosave(options.autosave)
  if(options.autosave&&(options.mode??'rich')!=='rich')throw Error('Autosave requires a rich document')
  let config = resolveConfig(options)
  const {mode} = config
  if (mode !== 'rich' && options.html != null) throw new Error('Use a plain string value for text fields')
  if (options.value != null && typeof options.value !== 'string') throw new TypeError('Expected a string')
  const root = document.createElement('section')
  root.className = 'qt'
  root.dataset.mode = mode
  const stats = document.createElement('div')
  stats.className = 'qt-stats'
  const panel = document.createElement('div')
  panel.className = 'qt-layout'
  const extraPanels = new Map()
  function count() {
    if (stats.hidden) return
    const text = engine.getText(), words = text.match(/\S+/gu)?.length || 0
    stats.textContent = words + (words === 1 ? ' word' : ' words') + '  ·  ' +
      (options.maxLength != null ? text.length+' / '+options.maxLength : Array.from(text).length)+' characters'
  }
  let countTimer
  function changed(value) {
    if(!stats.hidden){
      clearTimeout(countTimer)
      countTimer=setTimeout(()=>{countTimer=null;count()},180)
    }
    for (const {controller} of extraPanels.values()) controller?.update?.(value)
    saving?.update(engine.getDocument())
    options.onChange?.(value)
    if(mode==='rich')options.onDocumentChange?.(engine.getDocument())
  }
  const engine = (isNative(mode) ? nativeField : createEngine)(root,{...options,...config,configureToolbox:configure},changed)
  const {element} = engine
  const cleanup = new AbortController()
  const copy=copyControl(root,engine,options,cleanup.signal)
  for (const type of ['focus','blur','keydown']) {
    const handler = options[{focus:'onFocus',blur:'onBlur',keydown:'onKeyDown'}[type]]
    if (handler) element.addEventListener(type,handler,{capture:true,signal:cleanup.signal})
  }
  root.append(panel,stats)
  function render() {
    root.classList.toggle('qt-disabled',config.disabled)
    for (const [key,[,,,,unit]] of Object.entries(metrics)) {
      if (config.layout[key] == null) root.style.removeProperty('--qt-'+key)
      else root.style.setProperty('--qt-'+key,config.layout[key]+unit)
    }
    for(const k of Object.keys(themeRules)){
      const v=config.theme[k]
      const key='--qt-'+k
      if(v==null)root.style.removeProperty(key)
      else root.style.setProperty(key,typeof v==='number'?v+'px':k==='shadow'?{soft:'0 3px 14px #0001',strong:'0 6px 24px #0004',none:'none'}[v]:v)
    }
    const p=config.paragraphDefaults
    for(const [k,v] of Object.entries({alignment:p.align,paragraphIndent:p.indent,paragraphInset:(p.inset||0)+Math.max(0,-(p.indent||0)),before:p.before,after:p.after,leading:p.line,family:p.font})){
      if(v==null)root.style.removeProperty('--qt-'+k)
      else root.style.setProperty('--qt-'+k,typeof v==='number'&&k!=='leading'?v+'px':String(v))
    }
    engine.configure(config)
    copy.configure(config)
    stats.hidden = !config.panels.includes('stats') || options.type === 'password'
    if(stats.hidden){
      clearTimeout(countTimer)
      countTimer=null
      stats.textContent=''
    }else count()
    for (const [id,renderer] of Object.entries(options.panelExtensions ?? {})) {
      if (!config.panels.includes(id)) {
        extraPanels.get(id)?.destroy()
        extraPanels.delete(id)
      } else if (!extraPanels.has(id)) {
        const host = document.createElement('div')
        host.dataset.panel = id
        root.append(host)
        const controller = renderer(host,{getValue:engine.getValue,focus:engine.focus,element})
        extraPanels.set(id,{controller,destroy(){controller?.destroy?.();host.remove()}})
        controller?.update?.(engine.getValue())
      }
    }
    panel.hidden = !config.panels.includes('layout') || !config.layoutControls.length
    if (panel.hidden) return
    if (panel.dataset.keys !== config.layoutControls.join(',')) {
      panel.dataset.keys = config.layoutControls.join(',')
      panel.replaceChildren()
      for (const id of config.layoutControls) {
        const [title,min,max,step,unit] = metrics[id]
        const label = document.createElement('label')
        label.textContent = title
        const range = document.createElement('input')
        Object.assign(range,{type:'range',min,max,step})
        range.setAttribute('aria-label',title)
        range.dataset.key = id
        range.oninput = () => configure({layout:{[id]:range.valueAsNumber}})
        const value = document.createElement('output')
        value.dataset.unit = unit
        label.append(range,value)
        panel.append(label)
      }
    }
    for (const range of panel.querySelectorAll('input')) {
      const key = range.dataset.key
      range.value = config.layout[key] ?? defaults[key]
      range.disabled = config.disabled
      range.nextSibling.textContent = range.value + range.nextSibling.dataset.unit
    }
  }
  function configure(patch) {
    if(Object.hasOwn(patch,'compatibility')){
      if(!!patch.compatibility?.extended!==!!options.compatibility?.extended)throw Error('Remount to change the document profile')
      if(formatOf(patch)!==formatOf(options))throw Error('Remount to change the document format')
      const {compatibility,...settings}=patch
      patch=settings
    }
    validateList(Object.keys(patch),dynamic)
    if(patch.toolbar!==undefined&&!('toolbarVisible' in patch))patch={toolbarVisible:undefined,toolbarSettings:options.toolbarSettings,...patch}
    config = resolveConfig({...config,footnotes:options.footnotes,compatibility:options.compatibility,...patch,extensions:options.extensions,panelExtensions:options.panelExtensions,layout:{...config.layout,...patch.layout}})
    render()
    options.onConfigChange?.(structuredClone({...config,...(options.compatibility?{compatibility:options.compatibility}:{})}))
  }
  render()
  mount.append(root)
  if (element.form) element.form.addEventListener('reset',() => queueMicrotask(count),{signal:cleanup.signal})
  return {
    element,root,configure,copyAllText:copy.copyAllText,
    refreshImages(){for(const frame of element.querySelectorAll('.qt-asset-actions'))frame.dispatchEvent(new Event('qt-refresh'))},
    getConfig:() => structuredClone({...config,...(options.compatibility?{compatibility:options.compatibility}:{})}),
    flush:()=>saving?.flush()??Promise.resolve(),
    getDocument:mode==='rich'?engine.getDocument:undefined,
    setDocument:mode==='rich'?snapshot=>{
      if(typeof snapshot?.html!=='string')throw TypeError('Expected a document snapshot')
      if(engine.setValue(snapshot.html,snapshot.footnotes,true))saving?.reset()
      count()
      for(const {controller} of extraPanels.values())controller?.update?.(engine.getValue())
    }:undefined,
    execute:mode==='rich'?engine.execute:undefined,
    getCompatibilityReport:()=>mode==='rich'?inspectHTML(engine.getValue(),{...options,footnotes:engine.getDocument().footnotes}):null, setToolbar:toolbar => configure({toolbar}),
    getValue:engine.getValue, getText:engine.getText, focus:engine.focus,
    getHTML() {
      if (mode === 'rich') return engine.getValue()
      const box = document.createElement('div')
      box.textContent = engine.getValue()
      return box.innerHTML.replaceAll('\n','<br>')
    },
    setValue(value) {
      if (typeof value !== 'string') throw new TypeError('Expected a string')
      if(engine.setValue(value))saving?.reset()
      count()
      for (const {controller} of extraPanels.values()) controller?.update?.(engine.getValue())
    },
    destroy() {
      if(cleanup.signal.aborted)return
      clearTimeout(countTimer)
      cleanup.abort()
      try{
        saving?.reset()
        for(const item of extraPanels.values())item.destroy()
      }finally{
        extraPanels.clear()
        try{engine.destroy()}finally{root.remove()}
      }
    },
  }
}
