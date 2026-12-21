import {httpsTarget} from './links.js'
import {protectedMarks} from './records.js'
import {Decoration,DecorationSet} from 'prosemirror-view'
import {toggleMark,setBlockType,lift,wrapIn} from 'prosemirror-commands'
import {blocks,paragraphCSS,alignments} from './formats.js'
import {button,el,popupForm,commit} from './ui.js'

function blockKind(pos) {
  const p=pos.parent
  for(let i=pos.depth;i>0;i--)if(pos.node(i).type.name==='blockquote')return 'quote'
  return p.type.name==='pre'?'pre':p.attrs.level?'h'+p.attrs.level:p.attrs.variant||'normal'
}
export function selectedBlock(state) {
  return blockKind(state.selection.$from)
}
export function selectedMark(state,id) {
  const {$from}=state.selection
  return state.schema.marks[id]?.isInSet(state.storedMarks||$from.marks())?.attrs.value||''
}
function eachBlock(state,fn){
  const done=new Set()
  for(const {$from,$to} of state.selection.ranges){
    state.doc.nodesBetween($from.pos,$to.pos,(node,pos)=>{
      if(!['paragraph','heading'].includes(node.type.name)||done.has(pos))return
      done.add(pos)
      fn(node,pos)
    })
  }
}
function patchOne(tr,node,pos,patch,replace=false){
  const old=node.attrs.format||{}
  const fmt=replace?{}:{...old}
  for(const [k,v] of Object.entries(patch))if(v!=null&&v!=='')fmt[k]=v;else delete fmt[k]
  if(Object.keys(old).length===Object.keys(fmt).length&&Object.keys(fmt).every(k=>fmt[k]===old[k]))return
  tr.setNodeAttribute(pos,'format',Object.keys(fmt).length?fmt:null)
}
function patchBlocks(state,tr,patch,replace=false){
  eachBlock(state,(node,pos)=>patchOne(tr,node,pos,patch,replace))
  return tr
}
function formatMarks(state,tr,marks,remove=[]){
  if(state.selection.empty){
    let active=state.storedMarks||state.selection.$from.marks()
    for(const type of remove)active=type.removeFromSet(active)
    for(const mark of marks)active=mark.addToSet(active)
    return tr.setStoredMarks(active)
  }
  for(const {$from,$to} of state.selection.ranges){
    for(const type of remove)tr.removeMark($from.pos,$to.pos,type)
    for(const mark of marks)tr.addMark($from.pos,$to.pos,mark)
  }
  return tr
}
export function valueMark(view,id,value){
  const s=view.state,type=s.schema.marks[id]
  const mark=value?type.create({value}):null
  const tr=formatMarks(s,s.tr,mark?[mark]:[],[type])
  view.dispatch(tr)
  view.focus()
}
export function blockStyle(api,key){
  const {view}=api
  const s=view.state,n=s.schema.nodes
  const attrs={format:s.selection.$from.parent.attrs.format}
  const keepDestination=attrs=>s.doc.attrs.destinations?node=>({...attrs,destination:node.attrs.destination}):attrs
  let cmd
  if(key==='quote')cmd=selectedBlock(s)==='quote'?lift:wrapIn(n.blockquote)
  else if(key==='pre')cmd=setBlockType(n.pre)
  else if(/^h[1-6]$/.test(key))cmd=setBlockType(n.heading,keepDestination({...attrs,level:Number(key[1])}))
  else cmd=setBlockType(n.paragraph,keepDestination({...attrs,variant:key==='normal'?null:key}))
  if(key!=='quote'&&selectedBlock(s)==='quote')lift(s,view.dispatch)
  cmd(view.state,view.dispatch)
  view.focus()
}
function paragraphDialog(api) {
  const {view,root}=api,s=view.state
  const selected=[],matching=[]
  eachBlock(s,(node,pos)=>selected.push({node,pos}))
  if(!selected.length)return
  const first=selected[0]
  const kind=blockKind(s.doc.resolve(first.pos+1))
  const label=kind==='normal'?'normal paragraphs':kind==='quote'?'quote paragraphs':blocks[kind]+' blocks'
  s.doc.descendants((node,pos)=>{
    if(!node.isTextblock)return
    if(node.type.name!=='pre'&&blockKind(s.doc.resolve(pos+1))===kind)matching.push({node,pos})
    return false
  })
  const current=first.node.attrs.format||{}
  const touched=new Set()
  const ui=popupForm(root,'Paragraph settings',({scope,onlyEdited,...values})=>{
    if(!view.editable||view.state.doc!==s.doc)throw Error('The document changed. Reopen paragraph settings.')
    const targets=scope==='all'?matching:selected
    const partial=targets.length>1&&onlyEdited
    const patch=partial?Object.fromEntries([...touched].map(k=>[k,values[k]])):values
    const tr=view.state.tr
    for(const {node,pos} of targets)patchOne(tr,node,pos,patch)
    if(tr.docChanged)commit(view,tr)
  })
  ui.dialog.classList.add('qt-paragraph')
  const local=selected.length===1?'Current block':'Selection ('+selected.length+' blocks)'
  ui.field('scope','Apply to',{selected:local,all:'All '+label+' ('+matching.length+')'},'selected')
  const only=ui.field('onlyEdited','Only apply fields I change','checkbox',selected.length>1)
  const feedback=el('small','qt-scope-note')
  feedback.setAttribute('role','status')
  ui.body.append(feedback)
  const frame=el('div','qt-paragraph-preview')
  const text=first.node.textContent.trim()
  const preview=el('div','',text?text.slice(0,125)+(text.length>125?'…':''):'A paragraph begins here. Adjust the spacing and indentation to preview the result.')
  frame.append(preview)
  ui.body.append(frame)
  ui.field('align','Alignment',{'':'Inherit',left:'Left',center:'Center',right:'Right',justify:'Justify'},current.align||'')
  for(const [key,name,min,max] of [['indent','First line (px)',-192,192],['inset','Paragraph inset (px)',0,480],['before','Space before (px)',0,160],['after','Space after (px)',0,160],['line','Line spacing',1,4]]){
    ui.field(key,name,'number',current[key]??'',{min,max,step:'any',placeholder:'Inherit'})
  }
  const shortcuts=el('div','qt-indent-presets')
  const preset=api.config().paragraphDefaults.preset??48
  for(const [title,px] of [['Standard first line',preset],['Hanging',-preset],['None',0]]){
    shortcuts.append(button(title,()=>{
      ui.fields.indent.value=px
      ui.fields.indent.dispatchEvent(new Event('input',{bubbles:true}))
    }))
  }
  ui.body.append(shortcuts)
  const config=api.config()
  const defaults=kind==='normal'?{indent:config.layout.indent||0,line:config.layout.lineHeight||1.6,...config.paragraphDefaults}:{}
  const update=e=>{
    const key=e?.target.name
    if(key&&key!=='scope'&&key!=='onlyEdited')touched.add(key)
    const {scope:target,onlyEdited,...v}=ui.values()
    const count=target==='all'?matching.length:selected.length
    only.parentElement.hidden=count<2
    feedback.hidden=count<2
    feedback.textContent=onlyEdited?(touched.size?'Other paragraph settings stay as they are.':'Change a field below to apply it to the group.'):'All six settings will be copied, including inherited values.'
    ui.submit.textContent=count>1?'Apply to '+count:'Apply'
    ui.submit.disabled=count>1&&onlyEdited&&!touched.size
    const style={...defaults}
    for(const [k,val] of Object.entries(v))if(val!=null&&val!=='')style[k]=val
    preview.style.cssText=paragraphCSS(style)||''
    preview.style.fontWeight=kind.startsWith('h')||kind==='title'?'700':'400'
    preview.style.fontStyle=kind==='quote'?'italic':'normal'
  }
  ui.form.oninput=update
  update()
  ui.show()
}
function colorDialog(api,key) {
  const {view,root}=api
  const preview=el('div','qt-type-preview',view.state.doc.textBetween(view.state.selection.from,view.state.selection.to).slice(0,100)||'QuillenText')
  const property=key==='color'?'color':'backgroundColor'
  const ui=popupForm(root,key==='color'?'Text color':'Highlight',v=>valueMark(view,key,v.tint))
  ui.body.append(preview)
  const input=ui.field('tint','Custom color','color',selectedMark(view.state,key)||(key==='color'?'#146a59':'#ffe29a'))
  const palette=el('div','qt-palette')
  for(const v of ['#232824','#ffffff','#146a59','#16855d','#3866bb','#7044bc','#c12c54','#c2592e','#ffd462','#b8e4ce','#c6dcff','#ffe2d9']){
    const b=button('',()=>{input.value=v;ui.form.oninput()})
    b.style.backgroundColor=v
    b.setAttribute('aria-label',v)
    palette.append(b)
  }
  ui.body.append(palette)
  ui.form.oninput=()=>{preview.style[property]=input.value}
  ui.form.oninput()
  ui.footer.prepend(button('Remove',()=>{valueMark(view,key,null);ui.dialog.close()}))
  ui.show()
}
export function customSize(api) {
  const ui=popupForm(api.root,'Custom size',v=>valueMark(api.view,'size',v.size))
  ui.field('size','Font size in pixels','number',selectedMark(api.view.state,'size')||17,{min:8,max:144,required:true})
  ui.show()
}
function findDialog(api) {
  const {view,root}=api
  let index=0,cached,cacheDoc,highlights,activeHit
  function matches(){
    const term=ui.fields.query.value,all=[]
    if(!term)return all
    if(cached&&cacheDoc===view.state.doc)return cached
    const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
    const pattern=new RegExp(escaped,ui.fields.sensitive.checked?'g':'gi')
    cached=all
    cacheDoc=view.state.doc
    view.state.doc.descendants((node,pos)=>{
      if(!node.isTextblock)return
      const string=node.textBetween(0,node.content.size,'','\ufffc')
      for(const match of string.matchAll(pattern)){
        if(!match[0].includes('\ufffc'))all.push({from:pos+1+match.index,to:pos+1+match.index+match[0].length})
      }
    })
    return all
  }
  function show(step=0){
    const hits=matches()
    index=hits.length?(index+step+hits.length)%hits.length:0
    status.textContent=hits.length?(index+1)+' of '+hits.length:'No matches'
    api.searchDoc=view.state.doc
    if(highlights!==hits){
      highlights=hits
      activeHit=null
      api.search=DecorationSet.create(api.searchDoc,hits.map(({from,to})=>Decoration.inline(from,to,{class:'qt-hit'})))
    }
    if(activeHit)api.search=api.search.remove([activeHit])
    if(hits.length){
      activeHit=Decoration.inline(hits[index].from,hits[index].to,{class:'qt-current'})
      api.search=api.search.add(api.searchDoc,[activeHit])
    }
    view.dispatch(view.state.tr)
    const active=view.dom.querySelector('.qt-current')
    if(active){
      active.scrollIntoView({block:'center',inline:'nearest'})
      const rect=active.getBoundingClientRect()
      ui.dialog.classList.toggle('qt-find-left',rect.left>innerWidth/2)
      ui.dialog.classList.toggle('qt-find-bottom',rect.top<innerHeight/2)
    }
  }
  function replace(all) {
    const matchesNow=matches()
    if(!matchesNow.length||!view.editable)return
    const hits=all?[...matchesNow]:[matchesNow[index]||matchesNow[0]],tr=view.state.tr
    for(const {from,to} of hits.reverse())tr.insertText(ui.fields.replacement.value,from,to)
    commit(view,tr)
    show()
  }
  const ui=popupForm(root,'Find and replace',()=>{show(1);return false},'Next')
  const status=el('div','qt-match')
  status.setAttribute('role','status')
  ui.field('query','Find','text',view.state.doc.textBetween(view.state.selection.from,view.state.selection.to).slice(0,150))
  ui.field('replacement','Replace with')
  ui.field('sensitive','Match case','checkbox',false)
  const replacements=el('div','qt-replace')
  replacements.append(button('Replace',()=>replace(false)),button('Replace all',()=>replace(true)))
  ui.body.append(status,replacements)
  ui.footer.insertBefore(button('Previous',()=>show(-1)),ui.submit)
  ui.form.onkeydown=e=>{
    if(e.key==='Enter'&&e.target.tagName==='INPUT'&&!e.isComposing){e.preventDefault();show(e.shiftKey?-1:1)}
  }
  ui.dialog.addEventListener('close',()=>{
    api.search=api.searchDoc=null
    if(!view.isDestroyed)view.dispatch(view.state.tr)
  })
  ui.dialog.classList.add('qt-find')
  ui.fields.query.oninput=ui.fields.sensitive.onchange=()=>{index=0;cached=null;show()}
  ui.show()
  ui.fields.query.select()
  show()
}
function pasteDialog(api) {
  const ui=popupForm(api.root,'Paste as plain text',v=>{
    const {view}=api,s=view.state
    const lines=v.text.replace(/\r\n?/g,'\n').split('\n')
    const tr=s.tr.setStoredMarks([])
    lines.forEach((line,i)=>{
      if(i)tr.replaceSelectionWith(s.schema.nodes.hard_break.create(),false)
      if(line)tr.replaceSelectionWith(s.schema.text(line),false)
    })
    commit(view,tr)
  },'Paste')
  ui.field('text','Plain text','textarea','',{required:true,rows:6})
  ui.show()
}
function help(api){
  const ui=popupForm(api.root,'Keyboard shortcuts',()=>{},'Done')
  const {attribution}=api.options
  if(attribution!==false){
    const link=httpsTarget(attribution)
    const credit=el(link?'a':'span','qt-credit','Quillen Labs')
    if(link){credit.href=attribution;credit.target='_blank';credit.rel='noopener noreferrer nofollow'}
    const footer=el('span','qt-studio')
    footer.append(el('strong','','QuillenText by'),credit)
    ui.footer.prepend(footer)
  }
  const mac=/Mac|iPhone|iPad/.test(navigator.platform)
  const mod=mac?'⌘':'Ctrl',alt=mac?'⌥':'Alt'
  const groups={
    Writing:[['Writing tools',mod,'Shift','P'],['Footnote',mod,alt,'F'],['Comment',mod,alt,'M'],['Find and replace',mod,'F']],
    Editing:[['Undo',mod,'Z'],['Redo',mod,'Shift','Z'],['Paste plain text',mod,'Shift','V'],['Bold',mod,'B'],['Italic',mod,'I'],['Underline',mod,'U'],['Edit link',mod,'K']],
    Navigation:[['Next cell or indent list','Tab'],['Previous cell or outdent','Shift','Tab'],['Focus toolbar',alt,'F10'],['Move between tools','←','→'],['Close menu or exit view','Esc']],
  }
  for(const [name,commands] of Object.entries(groups)){
    ui.body.append(el('strong','qt-group-title',name))
    for(const [action,...keys] of commands){
      const row=el('div','qt-shortcut')
      row.append(el('span','',action),...keys.map(k=>el('kbd','',k)))
      ui.body.append(row)
    }
  }
  ui.show()
}
export function typography(api) {
  const dialog=fn=>(s,d)=>{if(d)fn(api);return true}
  const fmt=fn=>(s,d)=>{if(d)commit(api.view,patchBlocks(s,s.tr,fn()));return true}
  const preset=()=>api.config().paragraphDefaults.preset??48
  const paintTypes=s=>Object.values(s.schema.marks).filter(type=>type.name!=='link'&&!protectedMarks.includes(type.name)&&api.config().features[type.name]!==false)
  return {
    ...Object.fromEntries(alignments.map(align=>[align,fmt(()=>({align}))])),
    firstLine:fmt(()=>({indent:preset()})),hanging:fmt(()=>({indent:-preset()})),noIndent:fmt(()=>({indent:0,inset:0})),
    paragraph(s,d){
      if(s.selection.node?.isAtom||s.selection.empty&&s.selection.$from.parent.type.name==='pre')return false
      if(d)paragraphDialog(api)
      return true
    },color:dialog(()=>colorDialog(api,'color')),highlight:dialog(()=>colorDialog(api,'highlight')),
    find:dialog(findDialog),help:dialog(help),paste:dialog(pasteDialog),
    ...Object.fromEntries(['sup','sub','code'].map(k=>[k,(s,d)=>toggleMark(s.schema.marks[k])(s,d)])),
    clear(s,d){
      if(d){
        const tr=patchBlocks(s,s.tr,{},true)
        const types=Object.values(s.schema.marks).filter(t=>!protectedMarks.includes(t.name))
        if(s.selection.empty)for(const type of types)tr.removeMark(s.selection.$from.start(),s.selection.$from.end(),type)
        else formatMarks(s,tr,[],types)
        commit(api.view,tr)
      }
      return true
    },
    paint(s,d){
      if(d){
        const p=s.selection.$from
        const types=paintTypes(s)
        if(!api.paint){
          api.paint={marks:(s.storedMarks||p.nodeAfter?.marks||p.marks()).filter(m=>types.includes(m.type)),format:p.parent.attrs.format||{}}
          api.root.classList.add('qt-paint')
          api.refresh()
        }else{
          const tr=patchBlocks(s,s.tr,api.paint.format,true)
          const marks=api.paint.marks
          api.paint=null
          api.root.classList.remove('qt-paint')
          commit(api.view,formatMarks(s,tr,marks,types))
        }
      }
      return true
    },
    fullscreen:dialog(()=>api.mode('fullscreen')),focus:dialog(()=>api.mode('focus')),
  }
}
