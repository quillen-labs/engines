// Shared typed presentation attributes. Saved documents never supply raw CSS.
export const fonts = ['Source Serif 4','Inter','JetBrains Mono']
export const blocks = {normal:'Normal',title:'Title',subtitle:'Subtitle',h1:'Heading 1',h2:'Heading 2',h3:'Heading 3',h4:'Heading 4',h5:'Heading 5',h6:'Heading 6',quote:'Block quote',pre:'Code block'}
export const alignments = ['left','center','right','justify']
export const paragraph = {align:alignments,indent:[-192,192],inset:[0,480],before:[0,160],after:[0,160],line:[1,4]}
export const imageFields = ['alt','caption','width','align','position','height','crop','rotate','shadow','radius','border','margin','wrapGap','decorative','replace','background','print']
export const mediaFields = ['file','url','title','caption','width','height','align','description','transcript','poster','subtitles','speed','fullscreen','download','replace','remove']
export const tableFields = ['rows','columns','headers','merge','split','resize','width','align','border','stripe','caption','fill','padding','vertical','textAlign','clear','delete']
export const typeLabels = {font:'Font family',size:'Font size',color:'Text color',highlight:'Highlight',sup:'Superscript',sub:'Subscript',code:'Inline code',clear:'Clear formatting',paint:'Format painter',paragraph:'Paragraph settings',firstLine:'First-line indent',hanging:'Hanging indent',noIndent:'Remove indentation',left:'Align left',center:'Center text',right:'Align right',justify:'Justify',paste:'Paste as plain text',find:'Find and replace',help:'Keyboard shortcuts',fullscreen:'Fullscreen',focus:'Focus mode',audio:'Insert audio',video:'Insert video',background:'Page background'}
export const color = /^#[a-fA-F0-9]{6}$/
export const family = /^[\p{L}\p{N} _-]{1,60}$/u
export function check(value,rule) {
  if (rule instanceof RegExp) return typeof value==='string' && rule.test(value)
  if (typeof rule === 'function') return rule(value)
  if (typeof rule[0] === 'number') return Number.isFinite(value) && value>=rule[0] && value<=rule[1]
  return rule.includes(value)
}
export function clean(obj,rules) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('Invalid settings')
  for (const [k,v] of Object.entries(obj)) if (!Object.hasOwn(rules,k) || !check(v,rules[k])) throw Error('Unsupported setting '+k)
  return {...obj}
}
export function readOptions(el,rules) {
  const raw=el.getAttribute('data-qt')
  if (!raw) return null
  try {return clean(JSON.parse(raw),rules)} catch {return null}
}
export const encoded = obj => obj && Object.keys(obj).length ? JSON.stringify(obj) : null
export function paragraphCSS(p={}) {
  const indent=p?.indent, inset=p?.inset
  return [p?.align && 'text-align:'+p.align, indent!=null && 'text-indent:'+indent+'px',
    (inset!=null || indent<0) && 'padding-inline-start:'+((inset||0)+Math.max(0,-(indent||0)))+'px',
    p?.line && 'line-height:'+p.line, p?.before!=null && 'margin-top:'+p.before+'px',
    p?.after!=null && 'margin-bottom:'+p.after+'px'].filter(Boolean).join(';') || null
}
export function textBlock(tag,level) {
  const attrs={format:{default:null},destination:{default:null}}
  if(level) attrs.level={default:1}
  if(tag==='p') attrs.variant={default:null}
  const parseDOM=(level?[1,2,3,4,5,6]:[null]).map(i=>({tag:i?'h'+i:tag,getAttrs(el){
    const variant=el.dataset.variant
    return {format:readOptions(el,paragraph),...(i?{level:i}:{}),...(tag==='p'?{variant:['title','subtitle'].includes(variant)?variant:null}:{})}
  }}))
  return {attrs,parseDOM,content:'inline*',group:'block',defining:!!level,toDOM({attrs:a}){
    return [level?'h'+a.level:tag,{'data-qt-destination':a.destination,'data-variant':a.variant,'data-qt':encoded(a.format),style:paragraphCSS(a.format)},0]
  }}
}
function styled(id,rule,prop,transform=String) {
  const attr='data-qt-'+id
  return {attrs:{value:{}},parseDOM:[{tag:'span['+attr+']',getAttrs(el){
    const str=el.getAttribute(attr),value=id==='size'?Number(str):str
    return check(value,rule)?{value}:false
  }}],toDOM:({attrs:{value}})=>['span',{[attr]:value,style:prop+':'+transform(value)},0]}
}
export const extraMarks={
  font:styled('font',family,'font-family',v=>'"'+v+'"'),size:styled('size',[8,144],'font-size',v=>v+'px'),
  color:styled('color',color,'color'),highlight:styled('highlight',color,'background-color'),
  sup:{excludes:'sub sup',parseDOM:[{tag:'sup'}],toDOM:()=>['sup',0]},
  sub:{excludes:'sup sub',parseDOM:[{tag:'sub'}],toDOM:()=>['sub',0]},
  code:{code:true,parseDOM:[{tag:'code'}],toDOM:()=>['code',0]},
}

export const metrics = {
  indent:['First-line indent',0,96,1,'px'], gap:['Paragraph gap',0,64,1,'px'],
  lineHeight:['Line height',1,3,0.05,''], fontSize:['Text size',12,40,1,'px'], padding:['Padding',0,96,1,'px'],
}
export const defaults = {indent:0,gap:12,lineHeight:1.6,fontSize:17,padding:24}
export function validateLayout(layout) {
  for (const [key,value] of Object.entries(layout)) {
    const [,min,max] = metrics[key]
    if (!Number.isFinite(value) || value < min || value > max) throw new RangeError('Invalid layout value for '+key)
  }
}
