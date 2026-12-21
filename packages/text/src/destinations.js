import {commit,el,popupForm} from './ui.js'

export const destinationName=/^[A-Za-z][\w.-]{0,127}$/

// Rename references in text and in preserved captions in the same history step.
export function editDestination(api){
  const {view}=api,state=view.state,{$from}=state.selection
  if(!['heading','paragraph'].includes($from.parent.type.name))return
  const old=$from.parent.attrs.destination,targets=state.doc.attrs.destinations||[]
  const ui=popupForm(api.root,'Link destination',({target})=>{
    if(!view.editable||view.state.doc!==state.doc||api.config().features.link===false)throw Error('Reopen the link destination.')
    const name=target.trim()||null
    if(name===old)return
    if(name&&!destinationName.test(name))throw Error('Start with a letter and use only letters, digits, dots, underscores or hyphens.')
    if(targets.includes(name))throw Error('This destination is already used.')
    const tr=state.tr.setNodeAttribute($from.before(),'destination',name)
    const next=targets.filter(t=>t!==old)
    if(name)next.push(name)
    tr.setDocAttribute('destinations',next.length?next:null)
    const rename=attrs=>{
      if(!name)throw Error('Remove links to this destination before deleting it.')
      return {...attrs,href:'#'+name}
    }
    const link=state.schema.marks.link
    if(old)state.doc.descendants((node,pos)=>{
      const mark=link.isInSet(node.marks)
      if(mark?.attrs.href==='#'+old)tr.addMark(pos,pos+node.nodeSize,link.create(rename(mark.attrs)))
      if(node.attrs.imageLink==='#'+old)tr.setNodeAttribute(pos,'imageLink',rename({}).href)
      if(!node.attrs.captionRuns)return
      let touched=false
      const runs=node.attrs.captionRuns.map(run=>!run.marks?run:{...run,marks:run.marks.map(m=>{
        if(m.type!=='link'||m.attrs.href!=='#'+old)return m
        touched=true
        return {...m,attrs:rename(m.attrs)}
      })})
      if(touched)tr.setNodeAttribute(pos,'captionRuns',runs)
    })
    commit(view,tr)
  },'Save destination')
  ui.field('target','Destination ID','text',old||'',{maxLength:128,placeholder:'chapter-one'})
  ui.body.append(el('small','','Use # followed by this ID as a link address. Renaming updates links in this document. Clear the ID to remove an unused destination.'))
  ui.show()
}
