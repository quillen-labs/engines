import {resizedColumns} from './table-layout.js'
import {captionDOM,fillCaption} from './captions.js'
import {TableView,tableNodes,TableMap,selectedRect,addRowBefore,addRowAfter,addColumnBefore,addColumnAfter,deleteRow,deleteColumn,mergeCells,splitCell,toggleHeader,deleteTable,isInTable} from 'prosemirror-tables'
import {TextSelection} from 'prosemirror-state'
import {color,encoded,readOptions,alignments} from './formats.js'
import {el,button,popupForm,commit} from './ui.js'

const tableRules={caption:v=>typeof v==='string',width:[10,100],align:['left','center','right'],border:['grid','none','rows','strong'],stripe:v=>typeof v==='boolean'}
const cellRules={fill:color,padding:[0,80],vertical:['top','middle','bottom'],border:['solid','none','dashed','double'],borderColor:color,textAlign:alignments,height:[0,1000]}
export function cellCSS(a) {
  return [a.fill&&'background-color:'+a.fill,a.padding!=null&&'padding:'+a.padding+'px',a.vertical&&'vertical-align:'+a.vertical,
    a.borderWidth!=null&&'border-width:'+a.borderWidth+'px',a.border&&'border-style:'+a.border,a.borderColor&&'border-color:'+a.borderColor,a.textAlign&&'text-align:'+a.textAlign,a.height&&'height:'+a.height+'px'].filter(Boolean).join(';')
}
export const tables=tableNodes({tableGroup:'block',cellContent:'block+',cellAttributes:{legacyScope:{default:null},styleData:{
  default:null,getFromDOM:el=>readOptions(el,cellRules),setDOMAttr(data,attrs){if(data){attrs['data-qt']=encoded(data);attrs.style=cellCSS(data)||null}}
}}})
tables.table.attrs={styleData:{default:null},figureCaption:{default:false},captionRuns:{default:null}}
tables.table.parseDOM=[{tag:'table',contentElement:'tbody',getAttrs:el=>({styleData:readOptions(el,tableRules)})}]
tables.table.toDOM=node=>{
  const data=node.attrs.styleData
  const out=['table',{'data-qt':encoded(data)}]
  if(data?.caption){
    const label=captionDOM('caption',node,data.caption)
    if(data.captionAlign)label.style.textAlign=data.captionAlign
    out.push(label)
  }
  if(data?.columns)out.push(['colgroup',...data.columns.map(v=>['col',{style:'width:'+v+'%'}])])
  out.push(['tbody',0])
  return out
}
export function styleTable(table,data={}){
  const node=table.parentElement
  node.style.width=(data.width||100)+'%'
  node.style.marginLeft=data.align==='left'?'0':'auto'
  node.style.marginRight=data.align==='right'?'0':'auto'
  table.dataset.border=data.border||'grid'
  table.classList.toggle('qt-striped',!!data.stripe)
}
export class TableSurface extends TableView {
  constructor(node,w){super(node,w);this.render(node)}
  render(node){
    const data=node.attrs.styleData||{}
    styleTable(this.table,data)
    if(data.columns){
      for(const [i,col] of [...this.colgroup.children].entries())col.style.width=data.columns[i]+'%'
      this.table.style.width='100%'
    }
    // Keep colgroup first for ProseMirror's resize handler.
    if(data.caption){
      const label=this.table.caption||el('caption')
      if(!label.parentNode)this.table.insertBefore(label,this.contentDOM)
      label.contentEditable='false'
      label.style.textAlign=data.captionAlign||''
      fillCaption(label,node,data.caption)
    }else this.table.caption?.remove()
  }
  update(node){if(!super.update(node))return false;this.render(node);return true}
  ignoreMutation(m){return m.type!=='selection'&&!this.contentDOM.contains(m.target)}
}
export function addScope(table){
  const row=table.rows[0]
  if(!row)return
  const top=[...row.cells].every(c=>c.tagName==='TH')
  for(const r of table.rows)for(const c of r.cells)if(c.tagName==='TH')c.scope=top&&r===row?'col':c.cellIndex===0?'row':'col'
}
function columnChange(command,operation){
  return (state,dispatch)=>{
    if(!dispatch||!isInTable(state))return command(state,dispatch)
    const {table,tableStart,left,right}=selectedRect(state)
    const data=table.attrs.styleData
    if(!data?.columns)return command(state,dispatch)
    return command(state,tr=>{
      const columns=resizedColumns(data.columns,operation==='after'?right:left,right,operation!=='delete')
      if(columns.length)tr.setNodeAttribute(tableStart-1,'styleData',{...data,columns})
      dispatch(tr)
    })
  }
}
export const tableActions={
  rowBefore:['Row above',addRowBefore,'rows'],rowAfter:['Row below',addRowAfter,'rows'],
  columnBefore:['Column left',columnChange(addColumnBefore,'before'),'columns'],columnAfter:['Column right',columnChange(addColumnAfter,'after'),'columns'],
  headerRow:['Header row',toggleHeader('row'),'headers'],headerColumn:['Header column',toggleHeader('column'),'headers'],
  merge:['Merge cells',mergeCells,'merge'],split:['Split cell',splitCell,'split'],
  cellStyle:['Cell properties',isInTable],tableStyle:['Table properties',isInTable],
  deleteRow:['Delete row',deleteRow,'rows'],deleteColumn:['Delete column',columnChange(deleteColumn,'delete'),'columns'],deleteTable:['Delete table',deleteTable,'delete'],
}
export function isHeader(s,key){
  const {table,map}=selectedRect(s)
  const row=key==='headerRow'
  const cells=map.cellsInRect({left:0,top:0,right:row?map.width:1,bottom:row?1:map.height})
  return cells.every(pos=>table.nodeAt(pos).type.spec.tableRole==='header_cell')
}
export function insertDialog({root,view,config}) {
  const ui=popupForm(root,'Insert table',({rows,cols,head,side})=>{
    const {state}=view,n=state.schema.nodes
    const node=n.table.create(null,Array.from({length:rows},(_,i)=>n.table_row.create(null,Array.from({length:cols},(_,j)=>
      (i===0&&head||j===0&&side?n.table_header:n.table_cell).createAndFill()))))
    const tr=state.tr.replaceSelectionWith(node)
    if(tr.doc.lastChild===node)tr.insert(tr.doc.content.size,n.paragraph.create())
    tr.doc.descendants((child,pos)=>{if(child===node)tr.setSelection(TextSelection.create(tr.doc,pos+4))})
    commit(view,tr)
  },'Create table')
  const grid=el('div','qt-grid')
  ui.body.append(grid)
  const rows=ui.field('rows','Rows','number',3,{min:1,max:100,required:true})
  const cols=ui.field('cols','Columns','number',3,{min:1,max:30,required:true})
  if(config().tableControls.includes('headers')){
    ui.field('head','Header row','checkbox',true)
    ui.field('side','Header column','checkbox',false)
  }
  function show(r,c){[...grid.children].forEach((b,i)=>b.classList.toggle('chosen',Math.floor(i/10)<r&&i%10<c))}
  for(let r=1;r<=6;r++)for(let c=1;c<=10;c++){
    const b=button('',()=>{rows.value=r;cols.value=c;show(r,c);ui.form.requestSubmit()})
    b.title=c+' columns × '+r+' rows'
    b.setAttribute('aria-label',b.title)
    b.onpointerenter=()=>show(r,c)
    b.onfocus=b.onpointerenter
    grid.append(b)
  }
  grid.onpointerleave=rows.oninput=cols.oninput=()=>show(rows.value,cols.value)
  show(3,3)
  ui.show()
}

export function properties({root,view,config,ck},whole){
  const state=view.state,r=selectedRect(state),rules=whole?tableRules:cellRules
  const ids=r.map.cellsInRect(r)
  const current=(whole?r.table:r.table.nodeAt(ids[0])).attrs.styleData||{}
  const controls=config().tableControls
  const touched=new Set()
  const ui=popupForm(root,whole?'Table properties':'Cell properties',values=>{
    const tr=state.tr,patch={}
    for(const k of touched)if(Object.hasOwn(rules,k)&&values[k]!=null)patch[k]=values[k]
    if(!view.editable||view.state.doc!==state.doc)throw Error('Reopen the table settings.')
    if(!touched.size)return
    if(ck&&['padding','width'].some(k=>patch[k]!=null&&Number(patch[k].toFixed(6))!==patch[k]))
      throw Error('Use up to six decimal places.')
    if(whole&&touched.has('columns')){
      const widths=values.columns.split(',').map(v=>Number(Number(v.trim()).toFixed(6)))
      if(widths.length!==r.map.width||widths.some(v=>!Number.isFinite(v)||v<0.01||v>100)||Math.abs(widths.reduce((x,y)=>x+y,0)-100)>=0.1)
        throw Error('Enter one percentage per column, totaling 100.')
      patch.columns=widths
    }
    if(whole)tr.setNodeMarkup(r.tableStart-1,undefined,{...r.table.attrs,styleData:{...current,...patch}})
    else{
      const changed=new Map()
      for(const id of ids){
        const attrs=r.table.nodeAt(id).attrs
        changed.set(id,{...attrs,styleData:values.clear?null:{...attrs.styleData,...patch}})
      }
      if(touched.has('columnWidth')&&values.columnWidth){
        const map=r.map
        for(let row=0;row<map.height;row++)for(let c=r.left;c<r.right;c++){
          const id=map.map[row*map.width+c]
          const attrs=changed.get(id)||r.table.nodeAt(id).attrs
          const widths=attrs.colwidth?.slice()||Array(attrs.colspan).fill(0)
          widths[c-map.findCell(id).left]=values.columnWidth
          changed.set(id,{...attrs,colwidth:widths})
        }
      }
      if(touched.has('height'))for(const id of r.map.cellsInRect({...r,left:0,right:r.map.width})){
        const attrs=changed.get(id)||r.table.nodeAt(id).attrs
        changed.set(id,{...attrs,styleData:{...attrs.styleData,height:values.height||0}})
      }
      for(const [id,attrs] of changed)tr.setNodeMarkup(r.tableStart+id,undefined,attrs)
    }
    commit(view,tr)
  })
  const field=(id,label,type,initial,props={},key=id)=>{if(controls.includes(key))ui.field(id,label,type,current[id]??initial,props)}
  const preview=el('div','qt-cell-preview','Sample text')
  ui.body.append(preview)
  if(whole){
    if(!ck)field('caption','Table caption','text','')
    if(ck&&controls.includes('width'))ui.field('columns','Column widths (%)','text',current.columns?.join(', ')||'',{placeholder:'Comma-separated percentages'})
    field('width','Table width (%)','number',100,{min:10,max:100,step:'any'})
    field('align','Table alignment',{left:'Left',center:'Center',right:'Right'},'center')
    if(!ck)field('border','Borders',{grid:'Grid',none:'None',rows:'Horizontal only',strong:'Heavy'},'grid')
    field('stripe','Alternating rows','checkbox',false)
  }else{
    field('fill','Cell background','color','#eef6f4')
    field('border','Cell border',{solid:'Solid',dashed:'Dashed',double:'Double',none:'None'},'solid')
    field('borderColor','Border color','color','#999999',{},'border')
    field('padding','Cell padding (px)','number',8,{min:0,max:80,step:'any'})
    field('vertical','Vertical alignment',{top:'Top',middle:'Middle',bottom:'Bottom'},'top')
    field('textAlign','Text alignment',{left:'Left',center:'Center',right:'Right',justify:'Justify'},'left')
    field('columnWidth','Column width (px)','number',r.table.nodeAt(ids[0]).attrs.colwidth?.[0]||null,{min:32,max:4096},'resize')
    field('height','Row height (px)','number',0,{min:0,max:1000},'resize')
    field('clear','Clear cell styling','checkbox',false)
  }
  ui.form.oninput=e=>{
    touched.add(e.target.name)
    const v=ui.values()
    if(whole) {
      preview.style.width=(v.width||100)+'%'
      preview.textContent=v.caption||'Sample table'
      preview.style.borderWidth=v.border==='none'?'0':v.border==='strong'?'3px':'1px'
      preview.style.textAlign=v.align
      preview.classList.toggle('chosen',!!v.stripe)
    }else preview.style.cssText=v.clear?'':cellCSS({...current,...Object.fromEntries([...touched].map(k=>[k,v[k]]))})
  }
  ui.show()
}
