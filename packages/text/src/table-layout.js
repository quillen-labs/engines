import {TableMap} from 'prosemirror-tables'

export const maxTableSlots=50000

// TableMap allocates a dense rectangle. Count carried row spans before
// allocation, even for incomplete rows that the map would later reject.
export function boundedTableMap(table){
  const height=table.childCount
  const ends=new Map()
  let carried=0
  table.forEach((row,_,index)=>{
    carried-=ends.get(index)||0
    let width=carried
    row.forEach(cell=>{
      const {colspan,rowspan}=cell.attrs
      const end=index+rowspan
      if(end>height)throw Object.assign(Error('Unsupported table span'),{code:'span'})
      width+=colspan
      if(rowspan>1){
        carried+=colspan
        ends.set(end,(ends.get(end)||0)+colspan)
      }
    })
    if(width*height>maxTableSlots)throw Object.assign(Error('Unsupported table size'),{code:'table-size'})
  })
  return TableMap.get(table)
}

// Strict CSS subset for stored Rich HTML fragments. Never feed untrusted
// declarations into a live DOM style object, even for validation.
function requireValue(ok){
  if(!ok)throw Object.assign(Error('Unsupported table layout'),{code:'table-layout'})
}
function declarations(raw,handlers){
  if(raw==null)return
  const seen=new Set()
  for(const entry of raw.split(';')){
    if(!entry.trim())continue
    const [key,value,...extra]=entry.trim().toLowerCase().split(':').map(s=>s.trim())
    requireValue(!extra.length&&value&&Object.hasOwn(handlers,key)&&!seen.has(key))
    handlers[key](value)
    seen.add(key)
  }
  requireValue(seen.size)
}
function oneOf(value,values){
  requireValue(values.includes(value))
  return value
}
function percentage(s,min=0){
  requireValue(/^\d{1,3}(?:\.\d{1,8})?%$/.test(s))
  const n=parseFloat(s)
  requireValue(n>0&&n>=min&&n<=100)
  return n
}
const horizontal=['left','center','right','justify']
function rgb(value){
  if(/^#[a-f0-9]{6}$/.test(value))return value
  if(/^#[a-f0-9]{3}$/.test(value))return '#'+[...value.slice(1)].map(c=>c+c).join('')
  const m=/^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/.exec(value)
  requireValue(m&&m.slice(1).every(n=>+n<=255))
  return '#'+m.slice(1).map(n=>(+n).toString(16).padStart(2,'0')).join('')
}
function pixels(s,max){
  requireValue(/^(?:0|\d{1,3}(?:\.\d{1,6})?px)$/.test(s)&&parseFloat(s)<=max)
  return parseFloat(s)
}
export function readCellStyle(raw){
  if(raw==null)return null
  const data={}
  declarations(raw,{
    'background-color':v=>data.fill=rgb(v),
    'text-align':v=>data.textAlign=oneOf(v,horizontal),
    'vertical-align':v=>data.vertical=oneOf(v,['top','middle','bottom']),
    'border-color':v=>data.borderColor=rgb(v),
    'border-style':v=>data.border=oneOf(v,['none','solid','double','dashed']),
    'border-width':v=>data.borderWidth=pixels(v,16),
    padding:v=>data.padding=pixels(v,80)
  })
  return data
}
export function readTableStyle(figure,table,label,cols){
  const data={}
  let left,right
  declarations(figure?.getAttribute('style'),{
    width:v=>data.width=percentage(v,10),
    'margin-left':v=>left=oneOf(v,['auto','0','0px']),
    'margin-right':v=>right=oneOf(v,['auto','0','0px'])
  })
  if(left||right){
    requireValue(left&&right&&(left==='auto'||right==='auto'))
    data.align=left!=='auto'?'left':right!=='auto'?'right':'center'
  }
  declarations(table.getAttribute('style'),{width:v=>{
    requireValue(!data.width)
    data.width=percentage(v,10)
    data.widthOnTable=true
  }})
  declarations(label?.getAttribute('style'),{'text-align':v=>data.captionAlign=oneOf(v,horizontal)})
  if(cols){
    requireValue(cols.length&&cols.length<=1000)
    data.columns=cols.map(col=>{
      let width
      declarations(col.getAttribute('style'),{width:v=>width=percentage(v,0.01)})
      requireValue(width)
      return width
    })
    requireValue(Math.abs(data.columns.reduce((a,b)=>a+b,0)-100)<0.1)
  }
  return data
}
export function figureStyle(data){
  if(!data)return ''
  const {width,widthOnTable}=data
  const align=!data.classAlign&&data.align
  return [width&&!widthOnTable&&'width:'+width+'%',align&&'margin-left:'+(align==='left'?'0':'auto'),
    align&&'margin-right:'+(align==='right'?'0':'auto')].filter(Boolean).join(';')
}
export function resizedColumns(widths,from,to,add){
  const next=widths.slice()
  if(add){
    next.splice(from,0,100/widths.length)
  }else next.splice(from,to-from)
  const total=next.reduce((a,b)=>a+b,0)
  return next.map(v=>Number((v*100/total).toFixed(6)))
}
