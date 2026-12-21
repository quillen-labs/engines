import {editCaption,allowsCaption} from './caption-editor.js'
import {isInTable,selectedRect} from 'prosemirror-tables'
import {annotatedRanges,captionNotes} from './records.js'
import {button,el,responsiveBar,picker,popupForm} from './ui.js'
import {blocks,alignments} from './formats.js'
import {selectedBlock,selectedMark,blockStyle,customSize,valueMark} from './actions.js'
import {tableActions,isHeader,properties} from './tables.js'
import {mediaDialog} from './av.js'

export function bars(api,commands,labels,extensions) {
  const {root}=api
  api.editCaption=(pos,id)=>editCaption(api,pos,id)
  api.allowsCaption=type=>allowsCaption(api,type)
  const top=root.querySelector('.qt-tools'),lower=el('div','qt-tools qt-secondary')
  const dock=el('div','qt-toolbox'),quick=el('div','qt-quick')
  const settings=button('Toolbox settings',()=>{
    const c=api.config()
    const ui=popupForm(root,'Toolbox settings',({counts,...settings})=>{
      const panels=api.config().panels.filter(id=>id!=='stats')
      if(counts)panels.push('stats')
      api.options.configureToolbox({...settings,panels})
    })
    const pos=ui.field('toolbarPosition','Position',{top:'Top',left:'Left',right:'Right'},c.toolbarPosition)
    ui.field('toolbarVisible','Show toolbar','checkbox',c.toolbarVisible)
    const sticky=ui.field('toolbarSticky','Keep toolbar visible while scrolling','checkbox',c.toolbarSticky)
    const full=ui.field('toolbarExpanded','Expand side toolbox','checkbox',c.toolbarExpanded)
    ui.field('counts','Show word and character count','checkbox',c.panels.includes('stats'))
    pos.oninput=()=>{
      sticky.disabled=pos.value!=='top'
      if(sticky.disabled)sticky.checked=true
      full.closest('.qt-row').hidden=!sticky.disabled
    }
    pos.oninput()
    ui.footer.prepend(button('Restore defaults',()=>{
      const panels=c.panels.filter(id=>id!=='stats')
      if(api.options.panels.includes('stats'))panels.push('stats')
      api.options.configureToolbox({toolbarPosition:'top',toolbarVisible:true,toolbarSticky:true,toolbarExpanded:false,panels})
      ui.dialog.close()
    }))
    ui.show()
  },'toolbox')
  const expand=button('Expand toolbox',()=>api.options.configureToolbox({toolbarExpanded:!api.config().toolbarExpanded}),'more')
  const review=button('Review and notes',()=>run(commands.review),'review')
  const count=el('span','qt-count')
  review.append(el('span','qt-review-name','Review and notes'),' ',count)
  review.className='qt-review'
  quick.append(review,settings,expand)
  top.before(dock)
  dock.append(top,lower,quick)
  const context=root.querySelector('.qt-context')
  const rows=[responsiveBar(top,'Formatting'),responsiveBar(lower,'Formatting options'),responsiveBar(context,'Selection controls')]
  let dismissed
  function dismiss(){
    if(context.hidden)return false
    dismissed=api.view.state.selection
    context.hidden=true
    api.view.focus()
    return true
  }
  const close=button('Dismiss selection controls',dismiss,'close')
  close.className='qt-dismiss'
  context.append(close)
  context.addEventListener('keydown',e=>{
    if(e.key==='Escape'){
      e.preventDefault()
      e.stopImmediatePropagation()
      dismiss()
    }
  },true)
  function reselect(){
    if(!dismissed)return
    dismissed=null
    refresh()
    rows[2].layout()
  }
  api.view.dom.addEventListener('click',reselect)
  let signature='',contextKeys='',items=[],contextItems=[]
  function run(action){
    if(!api.view.editable)return
    api.view.focus()
    action(api.view.state,api.view.dispatch,api.view)
    refresh()
  }
  let lastLayout,frame
  function layout(){
    const c=api.config(),shown=c.toolbarVisible&&items.length>0
    const side=shown&&root.clientWidth>=720&&c.toolbarPosition!=='top'
    const expanded=side&&c.toolbarExpanded
    root.classList.toggle('qt-side',side)
    dock.classList.toggle('qt-roomy',!side&&root.clientWidth>=780)
    root.classList.toggle('qt-expanded',expanded)
    root.classList.toggle('qt-right',side&&c.toolbarPosition==='right')
    dock.classList.toggle('qt-sticky',c.toolbarSticky)
    dock.classList.toggle('qt-two',!lower.hidden)
    dock.classList.toggle('qt-closed',!shown)
    settings.hidden=!c.toolbarSettings||!c.toolbar.length
    settings.disabled=review.disabled=expand.disabled=c.disabled
    review.hidden=!shown||!c.toolbarSettings||c.features.review===false||c.mode!=='rich'||items.some(b=>b.dataset.tool==='review')
    review.disabled||=!api.view.editable
    expand.hidden=!side
    expand.title=expanded?'Collapse toolbox':'Expand toolbox'
    expand.setAttribute('aria-label',expand.title)
    expand.setAttribute('aria-expanded',String(expanded))
    quick.hidden=settings.hidden&&review.hidden&&expand.hidden
    dock.hidden=!shown&&quick.hidden
    const key=[shown,side,expanded,signature].join()
    if(!side)dock.style.removeProperty('max-height')
    if(lastLayout!==key){
      lastLayout=key
      for(const item of items)item.classList.toggle('qt-trim',side&&!expanded&&!['undo','redo','bold','italic','underline','link','image','table','writingTools','find','bullets','numbers'].includes(item.dataset.tool))
      rows[0].layout()
      rows[1].layout()
    }
    schedule()
  }
  function position(){
    frame=null
    if(api.view.isDestroyed)return
    if(root.classList.contains('qt-side')){
      const top=Math.max(0,root.getBoundingClientRect().top)
      const height=Math.max(180,Math.floor(innerHeight-top-8))+'px'
      if(dock.style.maxHeight!==height)dock.style.maxHeight=height
    }else dock.style.removeProperty('max-height')
    if(context.hidden)return
    const {selection}=api.view.state
    const cell=api.view.domAtPos(selection.head).node
    const anchor=selection.node?api.view.nodeDOM(selection.from):(cell.nodeType===1?cell:cell.parentElement)?.closest('td,th')||api.view.nodeDOM(selection.from-1)
    if(!anchor?.getBoundingClientRect)return
    const sheet=root.querySelector('.qt-sheet').getBoundingClientRect()
    const left=Math.max(4,sheet.left+4),right=Math.min(innerWidth-4,sheet.right-4)
    const table=anchor.closest('table')?.getBoundingClientRect()
    const rect=table&&table.height<innerHeight*.6?table:anchor.getBoundingClientRect()
    const top=Math.max(4,sheet.top-4,root.classList.contains('qt-side')?0:dock.getBoundingClientRect().bottom)
    const bottom=Math.min(innerHeight-4,sheet.bottom+4)
    const width=Math.min(right-left,contextItems.length*(parseFloat(getComputedStyle(root).getPropertyValue('--size'))||40)+contextItems.length*6+76)
    context.style.width=width+'px'
    const h=context.offsetHeight
    const y=rect.top-h-8>=top?rect.top-h-8:rect.bottom+8+h<=bottom?rect.bottom+8:Math.max(top,Math.min(bottom-h,rect.top-h-8))
    context.style.left=Math.max(left,Math.min(right-width,rect.left+(rect.width-width)/2))+'px'
    context.style.top=y+'px'
    context.classList.toggle('qt-up',y>innerHeight*.6)
    context.style.visibility=rect.bottom<top||rect.top>bottom||bottom-top<h?'hidden':''
  }
  function schedule(){if((!context.hidden||root.classList.contains('qt-side'))&&!frame)frame=requestAnimationFrame(position)}
  let resizeFrame,lastWidth
  const observer=new ResizeObserver(()=>{
    if(resizeFrame||root.clientWidth===lastWidth)return
    resizeFrame=requestAnimationFrame(()=>{
      resizeFrame=null
      lastWidth=root.clientWidth
      layout()
    })
  })
  observer.observe(root)
  window.addEventListener('scroll',schedule,true)
  window.addEventListener('resize',schedule)
  function configure(){
    const config=api.config()
    const {toolbar,features,blockStyles,fonts,theme}=config
    const sig=JSON.stringify([toolbar,features,blockStyles,fonts,theme])
    if(sig===signature){layout();return refresh()}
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
    layout()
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
    const caption=['editCaption','Edit caption',(state,d)=>{
      if(d)editCaption(api,state.selection.node?.type.name==='image'?state.selection.from:selectedRect(state).tableStart-1)
      return true
    }]
    if(image&&config.panels.includes('image')&&enabled('image')){
      entries.push(['editImage','Edit image',commands.image],['removeImage','Remove image',remove])
      if(name==='image'&&allowsCaption(api,'image'))entries.splice(1,0,caption)
    }else if(name==='savedEmbed'&&config.panels.includes('media')&&enabled('embed')){
      entries.push(['editMedia','Edit media link',commands.embed])
      if(config.mediaControls.includes('remove'))entries.push(['removeMedia','Remove media link',remove])
    }else if(media&&config.panels.includes('media')&&enabled(node.attrs.kind)){
      entries.push(['editMedia','Edit media',(state,d)=>{if(d)mediaDialog(api,state.selection.node.attrs.kind);return true}])
      if(config.mediaControls.includes('remove'))entries.push(['removeMedia','Remove media',remove])
    }else if(isInTable(s)&&config.panels.includes('table')&&enabled('table')){
      if(allowsCaption(api,'table'))entries.push(caption)
      for(const [id,[title,cmd,group]] of Object.entries(tableActions)){
        if(group&&!config.tableControls.includes(group))continue
        if(!group){
          const whole=id==='tableStyle'
          const keys=whole?['width','align',...(api.ck?[]:['border','stripe','caption'])]:['resize','fill','border','padding','vertical','textAlign','clear']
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
    const key=entries.map(e=>e[1]).join(',')
    const total=review.hidden?0:annotatedRanges(s.doc).length+captionNotes(s.doc).length
    if(!review.hidden&&count.textContent!==String(total)){
      count.textContent=String(total)
      review.title='Review and notes · '+total+(total===1?' item':' items')
      review.setAttribute('aria-label',review.title)
      review.classList.toggle('qt-active',!!total)
    }
    if(dismissed&&!s.selection.eq(dismissed))dismissed=null
    context.hidden=!entries.length||!!dismissed
    schedule()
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
  return {configure,refresh,dismiss,destroy(){
    api.view.dom.removeEventListener('click',reselect)
    observer.disconnect()
    cancelAnimationFrame(resizeFrame)
    window.removeEventListener('scroll',schedule,true)
    window.removeEventListener('resize',schedule)
    cancelAnimationFrame(frame)
    rows.forEach(row=>row.destroy())}}
}
