import {noteNumbers} from './records.js'
import {writing,writingLabels,taskView,smartRules} from './writing.js'
import { EditorState, Plugin } from 'prosemirror-state'
import {Slice} from 'prosemirror-model'
import { tableEditing, goToNextCell, isInTable, columnResizing, columnResizingPluginKey } from 'prosemirror-tables'
import {imageView,imageDialog,paintBackground} from './images.js'
import {player,mediaDialog} from './av.js'
import {TableSurface,insertDialog} from './tables.js'
import {bars} from './toolbar.js'
import {typography} from './actions.js'
import {typeLabels} from './formats.js'
import {button,el,commit} from './ui.js'
import { EditorView } from 'prosemirror-view'
import { history, undo, redo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { baseKeymap, chainCommands, lift, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands'
import { wrapInList, liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list'
import { inputRules, wrappingInputRule, textblockTypeInputRule, undoInputRule } from 'prosemirror-inputrules'
import {compatibleClipboard} from './clipboard.js'
import {formatOf,readFragment,writeCK,legacyLink,listIdentity,supported} from './compat.js'
import { schema, htmlOf, linkTarget, plainDoc } from './document.js'

const { nodes: n, marks: m } = schema
export const labels = { ...typeLabels,...writingLabels,
  block:'Paragraph style', table:'Insert table', image:'Image',
  undo: 'Undo', redo: 'Redo', bold: 'Bold', italic: 'Italic', underline: 'Underline',
  strike: 'Strikethrough', link: 'Link', bullets: 'Bulleted list', numbers: 'Numbered list',
  indent: 'Indent list item', outdent: 'Outdent list item', quote: 'Block quote',
}
const ancestor = ({selection: {$from}}, type) => {
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type === type) return d
  return 0
}

function list(type) {
  return (state, dispatch) => {
    if (ancestor(state, type)) return liftListItem(n.list_item)(state, dispatch)
    const other = type === n.bullet_list ? n.ordered_list : n.bullet_list
    const depth = ancestor(state, other)
    if (!depth) return wrapInList(type)(state, dispatch)
    const { $from, $to } = state.selection
    if ($to.depth < depth || $to.node(depth) !== $from.node(depth)) return false
    dispatch?.(state.tr.setNodeMarkup($from.before(depth), type))
    return true
  }
}

function linkAt(state) {
  const { $from, from, to, empty } = state.selection
  const mark = m.link.isInSet($from.nodeAfter?.marks ?? []) ||
               m.link.isInSet($from.nodeBefore?.marks ?? [])
  if (!empty || !mark) return {from, to, mark}
  let start = $from.index(), end = start
  const parent = $from.parent
  while (start > 0 && mark.isInSet(parent.child(start - 1).marks)) start--
  while (end < parent.childCount && mark.isInSet(parent.child(end).marks)) end++
  const pos = index => $from.start() + parent.content.cutByIndex(0, index).size
  return {from: pos(start), to: pos(end), mark}
}

export function createEngine(root, options, changed) {
  const {plugins = [], label = 'Document', mode, maxLength, extensions = {}, shortcuts = true, autoformat = true} = options
  const plain = mode === 'plain'
  const initial = options.value ?? options.html ?? ''
  const ck=formatOf(options)==='ckeditor5'
  const warning=el('div','qt-compat-warning')
  warning.setAttribute('role','status')
  function issue(code,message){
    warning.textContent=message
    options.onCompatibilityIssue?.({format:ck?'ckeditor5':'native',code,message})
  }
  function parse(value,footnotes=options.footnotes){
    if(plain)return plainDoc(value)
    try{return readFragment(value,{...options,footnotes}).doc}
    catch(e){issue(e.report?.limitations[0]||'markup',e.message);throw e}
  }
  const doc=parse(initial)
  let baseline = doc, original = initial, config = options
  const editable = () => !config.readOnly && !config.disabled
  const textOf = node => node.textBetween(0,node.content.size,'\n','\n')
  const getValue = () => plain ? textOf(view.state.doc) : view.state.doc.eq(baseline) ? original : (ck?writeCK:htmlOf)(view.state.doc)
  root.innerHTML = '<div class="qt-tools" role="group" aria-label="Formatting"></div>' +
    '<div class="qt-context" role="group" aria-label="Selection controls"></div><div class="qt-sheet"></div>' +
    '<dialog class="qt-dialog" aria-label="Edit link"><form>' +
    '<label>Link address<input autocomplete="off" placeholder="https://" required></label>' +
    '<div><button type="button" class="remove">Remove link</button><button type="button" class="cancel">Cancel</button>' +
    '<button type="submit">Apply</button></div></form></dialog>'
  root.append(warning)
  if(ck){
    const note=el('div','qt-compat-note','CKEditor mode · Only shared formatting tools are available.')
    root.prepend(note)
  }
  const tools = root.querySelector('.qt-tools')
  const dialog = root.querySelector('dialog'), field = dialog.querySelector('input')
  const remove = dialog.querySelector('.remove')
  function openLink(state, dispatch) {
    const {from, to, mark} = linkAt(state)
    if (!state.selection.$from.sameParent(state.selection.$to)) return false
    if (!dispatch) return true
    field.value = mark?.attrs.href || ''
    field.setCustomValidity('')
    remove.hidden = !state.doc.rangeHasMark(from, to, m.link)
    dialog.showModal()
    field.select()
    return true
  }
  function applyLink(href) {
    if (!editable()) return
    const {state} = view
    const {from, to} = linkAt(state)
    const tr = state.tr.removeMark(from, to, m.link)
    if (href) {
      if (from === to) tr.insertText(href, from)
      tr.addMark(from, from === to ? from + href.length : to, m.link.create({href}))
    }
    view.dispatch(tr)
    dialog.close()
  }
  dialog.querySelector('.cancel').onclick = () => dialog.close()
  dialog.onclose = () => { if (root.isConnected) view.focus() }
  remove.onclick = () => applyLink(null)
  field.oninput = () => field.setCustomValidity('')
  dialog.querySelector('form').onsubmit = event => {
    event.preventDefault()
    const href = (ck?legacyLink:linkTarget)(field.value)
    if (href) applyLink(href)
    else {
      field.setCustomValidity(ck?'Enter a web, mailto:, tel: or #anchor link.':'Enter an http://, https:// or mailto: address.')
      field.reportValidity()
    }
  }

  const bg=el('div','qt-background')
  const sheet=root.querySelector('.qt-sheet')
  sheet.append(bg)
  const exit=button('Exit view',()=>modeChange(null))
  exit.className='qt-exit'
  root.prepend(exit)
  function modeChange(name){
    const wasOn=name && root.classList.contains('qt-'+name)
    root.classList.remove('qt-fullscreen','qt-focus')
    if(name&&!wasOn)root.classList.add('qt-'+name)
    view.focus()
    refresh()
  }
  const records=()=>view.state.doc.attrs.footnotes??undefined
  const getDocument=()=>({html:getValue(),...(records()?{footnotes:structuredClone(records())}:{})})
  function replace(next){
    const tr=view.state.tr.replaceWith(0,view.state.doc.content.size,next.content)
    for(const [key,value] of Object.entries(next.attrs))tr.setDocAttribute(key,value)
    commit(view,tr)
  }
  function execute(key){
    if(!view.editable||!allowed(key)||!Object.hasOwn(commands,key))return false
    view.focus()
    return commands[key](view.state,view.dispatch,view)
  }
  const api={ck,parse:value=>parse(value,records()),replace,run:execute,history:[],value:getValue,get view(){return view},root,config:()=>config,options,refresh,mode:modeChange}
  const allowed=id=>config.features[id]!==false
  const show=(action,enabled=()=>true)=>(s,d)=>{if(!enabled(s))return false;if(d)action();return true}
  const commands = plain ? {undo,redo} : {
    ...typography(api),...writing(api),
    table:show(()=>insertDialog(api),s=>!isInTable(s)&&s.selection.$from.parent.isTextblock),
    image:show(()=>imageDialog(api),s=>!s.selection.node||['image','inlineImage'].includes(s.selection.node.type.name)),
    background:show(()=>imageDialog(api,true),()=>config.imageControls.includes('background')),
    audio:show(()=>mediaDialog(api,'audio')),video:show(()=>mediaDialog(api,'video')),
    undo, redo, link: openLink,
    bold: toggleMark(m.bold), italic: toggleMark(m.italic),
    underline: toggleMark(m.underline), strike: toggleMark(m.strike),
    bullets: list(n.bullet_list), numbers: list(n.ordered_list),
    indent: sinkListItem(n.list_item), outdent: liftListItem(n.list_item),
    quote: (s, d) => (ancestor(s, n.blockquote) ? lift : wrapIn(n.blockquote))(s, d),
  }
  for (const [id,extension] of Object.entries(extensions)) commands[id] = extension.command
  const historyKeys = {'Mod-z':undo,'Mod-y':redo,'Shift-Mod-z':redo}
  const keys = plain ? {...historyKeys, 'Shift-Enter':baseKeymap.Enter} : {
    'Mod-b': commands.bold, 'Mod-i': commands.italic, 'Mod-u': commands.underline,
    'Mod-Shift-p':commands.writingTools,'Mod-Alt-m':commands.comment,'Mod-Alt-f':commands.note,
    'Mod-k': openLink,'Mod-f':commands.find, ...historyKeys,
    'Shift-Enter': (state, dispatch) => {
      dispatch?.(state.tr.replaceSelectionWith(n.hard_break.create()).scrollIntoView())
      return true
    },
    Enter: splitListItem(n.list_item), Backspace: undoInputRule,
    Tab: chainCommands(goToNextCell(1), commands.indent), 'Shift-Tab': chainCommands(goToNextCell(-1), commands.outdent),
  }
  for(const [key,command] of Object.entries(keys)){
    const id=Object.keys(commands).find(k=>commands[k]===command)||({Tab:'indent','Shift-Tab':'outdent'})[key]
    if(id)keys[key]=(...args)=>editable()&&allowed(id)?command(...args):true
  }
  function rule(regex,type,group){
    const input=wrappingInputRule(regex,type),handler=input.handler
    input.handler=(...args)=>allowed(group)?handler(...args):null
    return input
  }
  const headingRule=plain?null:textblockTypeInputRule(/^(#{1,6}) $/,n.heading,m=>({level:m[1].length}))
  if(headingRule){
    const fn=headingRule.handler
    headingRule.handler=(s,m,...args)=>allowed('block')&&config.blockStyles.includes('h'+m[1].length)?fn(s,m,...args):null
  }
  const minColumn=32
  const resizing=plain?null:columnResizing({View:TableSurface,defaultCellMinWidth:56,cellMinWidth:minColumn})
  const resizeEnabled=()=>editable()&&allowed('table')&&config.tableControls.includes('resize')
  let releaseDrag
  function showColumnWidth(view,event){
    const drag=columnResizingPluginKey.getState(view.state)?.dragging
    if(!drag||releaseDrag)return
    const win=root.ownerDocument.defaultView
    const layer=el('div','qt-drag-layer'),badge=el('span','qt-column-width')
    layer.setAttribute('aria-hidden','true')
    layer.append(badge)
    root.append(layer)
    const move=e=>{
      badge.textContent=Math.max(minColumn,Math.round(drag.startWidth+e.clientX-drag.startX))+' px'
      badge.style.left=Math.max(4,Math.min(e.clientX+14,win.innerWidth-95))+'px'
      badge.style.top=Math.max(4,e.clientY-39)+'px'
    }
    releaseDrag=()=>{
      win.removeEventListener('mousemove',move)
      win.removeEventListener('mouseup',releaseDrag)
      win.removeEventListener('blur',releaseDrag)
      layer.remove()
      releaseDrag=null
    }
    move(event)
    win.addEventListener('mousemove',move)
    win.addEventListener('mouseup',releaseDrag)
    win.addEventListener('blur',releaseDrag)
  }
  if(resizing){
    const handlers=resizing.props.handleDOMEvents
    for(const key of ['mousedown','mousemove']){
      const handle=handlers[key]
      handlers[key]=(view,event)=>{
        if(!resizeEnabled())return false
        const handled=handle(view,event)
        if(key==='mousedown')showColumnWidth(view,event)
        return handled
      }
    }
  }
  const installed = [
    new Plugin({filterTransaction(tr,state) {
      if (!tr.docChanged) return true
      if (!editable()) return false
      if(ck&&!supported(tr.doc,options.compatibility.extended)){
        issue('format','This edit requires a format outside the CKEditor subset.')
        return false
      }
      if (!plain || maxLength == null) return true
      const length = textOf(tr.doc).length
      return length <= maxLength || length < textOf(state.doc).length
    }}),
    ...(ck?[listIdentity()]:[]),...plugins, history(), ...(!plain && autoformat ? [inputRules({ rules: [
      ...smartRules(()=>options.smartText!==false,id=>allowed(id)),
      rule(/^[-*] $/,n.bullet_list,'bullets'),rule(/^1\. $/,n.ordered_list,'numbers'),
      rule(/^> $/,n.blockquote,'quote'),headingRule,
    ]})] : []), ...(shortcuts ? [keymap(keys)] : []), keymap(baseKeymap), ...(plain ? [] : [resizing,tableEditing()]),
  ]
  const attrs = () => ({role:'textbox','aria-label':label,'aria-multiline':'true',spellcheck:String(options.spellcheck ?? true),
    'aria-readonly':String(!!config.readOnly),'aria-disabled':String(!!config.disabled),tabindex:config.disabled ? '-1' : '0',
    'aria-placeholder': config.placeholder || ''})
  const state = EditorState.create({doc, plugins:installed})
  const clipboard=ck?compatibleClipboard(options,issue):null
  const view = new EditorView(root.querySelector('.qt-sheet'), {
    state, attributes:attrs, editable,
    ...(clipboard?{handleDOMEvents:clipboard.handlers}:{}),
    handleKeyDown(view,e){
      if(e.key==='Escape'){
        if(api.paint){api.paint=null;root.classList.remove('qt-paint');refresh();return true}
        if(root.matches('.qt-fullscreen,.qt-focus')){modeChange(null);return true}
      }
      if(e.altKey&&e.key==='F10'){tools.querySelector('button:enabled')?.focus();return true}
      return false
    },
    ...(plain ? {handlePaste(view,event) {
      if (!editable()) return true
      const text = event.clipboardData?.getData('text/plain')
      if (text) view.dispatch(view.state.tr.replaceSelection(new Slice(plainDoc(text).content,1,1)).scrollIntoView())
      return true
    }} : {decorations:noteNumbers,nodeViews:{task:taskView(api),image:imageView(api.config,options.imageAdapter,ck),inlineImage:imageView(api.config,options.imageAdapter,ck),media:node=>player(node.attrs,options.mediaAdapter,config.mediaControls)}}),
    dispatchTransaction(tr) {
      const result = this.state.applyTransaction(tr)
      this.updateState(result.state)
      refresh()
      if (result.transactions.some(t => t.docChanged)){warning.textContent='';changed(getValue())}
    },
  })

  const bar=bars(api,commands,labels,extensions)
  let background
  function refresh(){
    const doc=view.state.doc
    view.dom.classList.toggle('qt-empty',doc.childCount===1&&doc.firstChild.isTextblock&&!doc.firstChild.content.size)
    if(releaseDrag&&!columnResizingPluginKey.getState(view.state)?.dragging)releaseDrag()
    if(doc.attrs.background!==background){
      background=doc.attrs.background
      paintBackground(bg,background)
    }
    bar.refresh()
  }
  
  return {
    element:view.dom, getValue,getDocument,execute, getText: () => textOf(view.state.doc),
    configure(next) {
      const newPlayer=!plain&&next.mediaControls.join()!==config.mediaControls.join()
      config = next
      if (!editable()) root.querySelectorAll('dialog[open]').forEach(d => d.close())
      view.setProps({attributes:attrs,editable,...(newPlayer?{nodeViews:{...view.props.nodeViews,media:node=>player(node.attrs,options.mediaAdapter,config.mediaControls)}}:{})})
      root.classList.toggle('qt-noresize',!resizeEnabled())
      if(resizing&&!resizeEnabled()&&columnResizingPluginKey.getState(view.state)?.activeHandle>=0){
        view.dispatch(view.state.tr.setMeta(columnResizingPluginKey,{setHandle:-1}))
      }
      root.classList.toggle('qt-noimagehandles',!editable()||!allowed('image')||!config.imageControls.includes('width'))
      bar.configure()
      refresh()
    },
    setValue(value,footnotes,paired=false) {
      if(paired&&!!footnotes!==!!options.footnotes)throw Error('Remount to change the record contract')
      if(value===getValue()&&(!paired||JSON.stringify(footnotes)===JSON.stringify(records())))return
      if(ck&&options.footnotes&&!paired)throw Error('Use setDocument for HTML with footnote records')
      const next = parse(value,footnotes)
      clipboard?.reset()
      api.history.length=0
      warning.textContent=''
      root.querySelectorAll('dialog[open]').forEach(d => d.close())
      baseline = next
      original = value
      view.updateState(EditorState.create({doc:next, plugins:installed}))
      refresh()
      return true
    },
    focus: () => view.focus(),
    destroy() { releaseDrag?.();bar.destroy();root.querySelectorAll('dialog[open]').forEach(d=>d.close());view.destroy() },
  }
}
