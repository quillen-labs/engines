import {isInTable} from 'prosemirror-tables'
import {button,el,responsiveBar,picker} from './ui.js'
import {blocks,alignments} from './formats.js'
import {selectedBlock,selectedMark,blockStyle,customSize,valueMark} from './actions.js'
import {tableActions,isHeader,properties} from './tables.js'
import {mediaDialog} from './av.js'

export function bars(api,commands,labels,extensions) {
  const {root}=api
  const top=root.querySelector('.qt-tools'),lower=el('div','qt-tools qt-secondary')
  top.after(lower)
  const context=root.querySelector('.qt-context')
  const rows=[responsiveBar(top,'Formatting'),responsiveBar(lower,'Formatting options'),responsiveBar(context,'Selection controls')]
  let signature='',contextKeys='',items=[],contextItems=[]
  function run(action){
    if(!api.view.editable)return
    api.view.focus()
    action(api.view.state,api.view.dispatch,api.view)
    refresh()
  }
  function configure(){
    const config=api.config()
    const {toolbar,features,blockStyles,fonts,theme}=config
    const sig=JSON.stringify([toolbar,features,blockStyles,fonts,theme])
    if(sig===signature)return refresh()
    signature=sig
    const first=[],second=[]
    let list=first
    items=[]
    for(const id of toolbar){
      if(features[id]===false)continue
      if(id==='|'){
        if(list.length&&list.at(-1).tagName!=='SPAN')list.push(el('span','qt-divider'))
        continue
      }
      if(list===first&&toolbar.length>19&&(id==='left'||id==='writingTools'&&first.length>=10||first.length>=19))list=second
      const title=labels[id]??extensions[id]?.label
      let item
      if(id==='block'){
        const choices=Object.fromEntries(blockStyles.filter(k=>k!=='quote'||features.quote!==false).map(k=>[k,blocks[k]]))
        item=picker(title,choices,'normal',key=>blockStyle(api,key))
      }else if(id==='font'){
        item=picker(title,{'':'Default font',...Object.fromEntries(fonts.map(name=>[name,name]))},'',key=>valueMark(api.view,'font',key),{search:true})
      }else if(id==='size'){
        item=picker(title,{'':'Auto',...Object.fromEntries([10,12,14,16,18,20,22,24,28,32,36,48,60,72].map(v=>['s'+v,v+' px'])),custom:'Custom…'},'',key=>key==='custom'?customSize(api):valueMark(api.view,'size',key?Number(key.slice(1)):null))
      }else{
        item=button(title,()=>run(commands[id]),extensions[id]?undefined:id)
        if(extensions[id])item.setAttribute('aria-label',title)
      }
      item.dataset.tool=id
      if(id==='paint')item.title='Copy formatting, select the target, then click again to apply'
      items.push(item)
      list.push(item)
    }
    for(const [i,nodes] of [first,second].entries()){
      if(nodes.at(-1)?.tagName==='SPAN')nodes.pop()
      ;[top,lower][i].hidden=!nodes.length
      rows[i].set(nodes)
    }
    refresh()
  }
  function contextual(s,config) {
    const {node}=s.selection
    const name=node?.type.name
    const image=['image','inlineImage'].includes(name)
    const media=name==='media'
    const entries=[]
    const remove=(state,d)=>{if(d)d(state.tr.deleteSelection());return true}
    if(!api.view.editable || config.mode!=='rich')return entries
    const enabled=k=>config.features[k]!==false
    if(image&&config.panels.includes('image')&&enabled('image')){
      entries.push(['editImage','Edit image',commands.image],['removeImage','Remove image',remove])
    }else if(media&&config.panels.includes('media')&&enabled(node.attrs.kind)){
      entries.push(['editMedia','Edit media',(state,d)=>{if(d)mediaDialog(api,state.selection.node.attrs.kind);return true}])
      if(config.mediaControls.includes('remove'))entries.push(['removeMedia','Remove media',remove])
    }else if(isInTable(s)&&config.panels.includes('table')&&enabled('table')){
      for(const [id,[title,cmd,group]] of Object.entries(tableActions)){
        if(group&&!config.tableControls.includes(group))continue
        if(!group){
          const whole=id==='tableStyle'
          const keys=whole?['width','align','border','stripe','caption']:['resize','fill','border','padding','vertical','textAlign','clear']
          if(!keys.some(k=>config.tableControls.includes(k)))continue
          entries.push([id,title,(_,d)=>{if(d)properties(api,whole);return true}])
        }else entries.push([id,title,cmd])
      }
    }
    return entries.filter(([id])=>enabled(id)&&config.contextTools.includes(id))
  }
  function refresh(){
    const {state:s,editable}=api.view,config=api.config()
    const {from,to,empty,$from}=s.selection,m=s.schema.marks,n=s.schema.nodes
    const entries=contextual(s,config)
    const key=entries.map(e=>e[0]).join(',')
    context.hidden=!entries.length
    if(key!==contextKeys){
      contextKeys=key
      contextItems=entries.map(([id,title,action])=>{
        const item=button(title,()=>run(action),id)
        item.dataset.tool=id
        return item
      })
      rows[2].set(contextItems)
    }
    entries.forEach(([id,,action],i)=>{
      const item=contextItems[i]
      item.disabled=!action(s)
      if(id==='headerRow'||id==='headerColumn')item.setAttribute('aria-pressed',String(isHeader(s,id)))
    })
    for(const item of items){
      const k=item.dataset.tool
      if(item.trigger){
        const selected=k==='block'?selectedBlock(s):selectedMark(s,k)
        item.set(k==='size'&&selected?'s'+selected:selected)
        item.trigger.disabled=!editable||!!s.selection.node||(k==='block'&&!config.blockStyles.length)
        continue
      }
      item.disabled=!editable||!commands[k]?.(s)
      let active
      if(m[k])active=empty?!!m[k].isInSet(s.storedMarks||$from.marks()):s.doc.rangeHasMark(from,to,m[k])
      const type={bullets:n.bullet_list,numbers:n.ordered_list,quote:n.blockquote}[k]
      if(type)active=Array.from({length:$from.depth},(_,j)=>$from.node(j+1)).some(node=>node.type===type)
      if(alignments.includes(k))active=($from.parent.attrs.format?.align||config.paragraphDefaults.align||'left')===k
      if(k==='paint')active=!!api.paint
      if(k==='fullscreen'||k==='focus')active=root.classList.contains('qt-'+k)
      if(active!==undefined)item.setAttribute('aria-pressed',String(active))
    }
    rows.forEach(row=>row.tab())
  }
  return {configure,refresh,destroy(){rows.forEach(row=>row.destroy())}}
}
