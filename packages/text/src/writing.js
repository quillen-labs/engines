import {button,commit,el,popupForm} from './ui.js'
import {icon} from './icons.js'
import {annotate,navigator,revisions} from './review.js'
import {legacyLink,readFragment} from './compat.js'
import {officeFragment} from './conversion.js'
import {Slice} from 'prosemirror-model'
import {InputRule,ellipsis,emDash} from 'prosemirror-inputrules'
import {TextSelection} from 'prosemirror-state'

export const writingLabels={
  writingTools:'Writing tools',note:'Footnote',comment:'Comment',suggestion:'Suggest a change',review:'Review and notes',
  revisions:'Saved versions',outline:'Document outline',bookmark:'Bookmark',characters:'Symbols and emoji',
  caseChange:'Change case',language:'Text language',task:'Task checkbox',listSettings:'List properties',
  rule:'Horizontal line',pageBreak:'Page break',officePaste:'Paste from Office',source:'Edit HTML',embed:'Media reference',
}
const groups=[
  ['Navigate and review',['outline','bookmark','note','comment','suggestion','review','revisions']],
  ['Insert',['characters','task','rule','pageBreak','embed']],
  ['Edit',['caseChange','language','listSettings','officePaste','source']],
]
function palette(api){
  const ui=popupForm(api.root,'Writing tools',()=>{},'Done')
  ui.dialog.classList.add('qt-writing')
  const field=ui.field('search','Find a tool','search','',{placeholder:'Search by name'})
  for(const [name,keys] of groups){
    const group=el('div','qt-toolset')
    group.append(el('strong','',name))
    for(const key of keys){
      if(api.config().features[key]===false)continue
      const b=button(writingLabels[key],()=>{
        ui.dialog.close()
        api.view.focus()
        api.run(key)
      })
      b.insertAdjacentHTML('afterbegin',icon(key))
      group.append(b)
    }
    if(group.childElementCount>1)ui.body.append(group)
  }
  field.oninput=()=>{
    for(const group of ui.body.querySelectorAll('.qt-toolset')){
      for(const b of group.querySelectorAll('button'))b.hidden=!b.textContent.toLowerCase().includes(field.value.trim().toLowerCase())
      group.hidden=!group.querySelector('button:not([hidden])')
    }
  }
  field.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();ui.body.querySelector('.qt-toolset button:not([hidden])')?.click()}
  }
  ui.show()
  field.focus()
}
function characters({root,view}){
  const ui=popupForm(root,'Symbols and emoji',v=>commit(view,view.state.tr.insertText(v.value)),'Insert')
  const field=ui.field('value','Characters','text','',{required:true})
  const grid=el('div','qt-glyphs')
  for(const symbol of '— – … “ ” ‘ ’ « » • § ¶ † ‡ © ® ™ ° € £ ¥ ₹ ± × ÷ ≠ ≤ ≥ ∞ √ ∑ π α β Ω ¼ ½ ¾ → ← ↔ ↑ ↓ ✓ ✗ ★ ♡ ● ◆ 😀 😄 🙂 🙌 👍 👏 🎉 💡 ❤️ ⭐ 📌 ✅ ⚠️ 📝'.split(' ')){
    grid.append(button(symbol,()=>{field.value+=symbol;field.focus()}))
  }
  ui.body.append(grid)
  ui.show()
}
function changeCase({root,view}){
  const s=view.state,{from,to}=s.selection
  const transform={lower:x=>x.toLowerCase(),upper:x=>x.toUpperCase(),
    title:x=>x.toLowerCase().replace(/(^|[^\p{L}\p{N}])\p{L}/gu,v=>v.toUpperCase())}
  const ui=popupForm(root,'Change case',({style})=>{
    if(from===to)throw Error('Select text before changing case.')
    const tr=s.tr,changes=[]
    s.doc.nodesBetween(from,to,(n,p)=>{
      if(!n.isText)return
      const start=Math.max(from,p),end=Math.min(to,p+n.nodeSize)
      changes.push({start,end,value:transform[style](n.text.slice(start-p,end-p)),marks:n.marks})
    })
    for(const c of changes.reverse())tr.replaceWith(c.start,c.end,s.schema.text(c.value,c.marks))
    tr.setSelection(TextSelection.create(tr.doc,from,tr.mapping.map(to)))
    commit(view,tr)
  })
  ui.field('style','Capitalization',{upper:'UPPERCASE',lower:'lowercase',title:'Title Case'},'upper')
  ui.show()
}
function language({view,root}){
  const s=view.state,{from,to}=s.selection,m=s.schema.marks.language
  const ui=popupForm(root,'Text language',v=>{
    if(from===to)throw Error('Select text first.')
    if(!/^[a-zA-Z]{2,8}(-[a-zA-Z0-9]{1,8})*$/.test(v.lang))throw Error('Use a language tag such as en or fr-CA.')
    commit(view,s.tr.addMark(from,to,m.create(v)))
  })
  ui.field('lang','Language tag','text',m.isInSet(s.selection.$from.marks())?.attrs.lang||'en')
  ui.field('dir','Text direction',{auto:'Automatic',ltr:'Left to right',rtl:'Right to left'},'auto')
  ui.footer.prepend(button('Remove',()=>{commit(view,s.tr.removeMark(from,to,m));ui.dialog.close()}))
  ui.show()
}
function listSettings({view,root}){
  const s=view.state,p=s.selection.$from
  let d=p.depth
  while(d&&p.node(d).type.name!=='ordered_list')d--
  const ui=popupForm(root,'List properties',v=>commit(view,s.tr.setNodeMarkup(p.before(d),undefined,v)))
  if(!d){ui.submit.hidden=true;ui.body.append(el('p','','Place the cursor in a numbered list.'))}
  else{
    ui.field('order','Start numbering at','number',p.node(d).attrs.order,{min:1,max:9999999,required:true})
    ui.field('reversed','Count down','checkbox',p.node(d).attrs.reversed)
  }
  ui.show()
}
function block(api,type,attrs){
  const {view}=api,s=view.state
  const tr=s.tr.replaceSelectionWith(s.schema.node(type,attrs),false)
  if(tr.doc.lastChild?.type.name===type)tr.insert(tr.doc.content.size,s.schema.node('paragraph'))
  commit(view,tr)
}
function embed(api){
  const ui=popupForm(api.root,'Media reference',v=>{
    if(!/^https:\/\//.test(v.url)||!legacyLink(v.url))throw Error('Enter an HTTPS address.')
    block(api,'savedEmbed',{url:v.url})
  },'Insert')
  ui.field('url','Media page address','url','',{required:true})
  ui.body.append(el('small','','This stores a reference. The editor never contacts the provider.'))
  ui.show()
}
function source(api){
  const ui=popupForm(api.root,'Edit HTML',v=>{
    const doc=api.parse(v.html)
    api.replace(doc)
  })
  const field=ui.field('html','Editable HTML','textarea',api.value(),{rows:12,spellcheck:false})
  field.classList.add('qt-source')
  ui.body.append(el('small','','Only supported document markup can be applied. Changes can be undone.'))
  ui.show()
}
function office(api){
  const {view,root}=api
  let raw
  const ui=popupForm(root,'Paste from Office',()=>{
    if(!raw)throw Error('Paste a formatted selection first.')
    const html=officeFragment(raw)
    const {doc}=readFragment(html,{compatibility:{format:'ckeditor5',extended:!api.ck||api.options.compatibility.extended}})
    const data=doc.toJSON()
    function clear(node){
      if(node.type==='list_item')delete node.attrs
      node.content?.forEach(clear)
    }
    clear(data)
    const normalized=view.state.schema.nodeFromJSON(data)
    const plain=normalized.content.content.every(n=>n.type.name==='paragraph')
    const tr=view.state.tr.replaceSelection(new Slice(normalized.content,plain?1:0,plain?1:0))
    commit(view,tr)
  },'Insert')
  const field=ui.field('paste','Paste formatted content','textarea','',{rows:6})
  ui.body.append(el('small','','Keeps basic emphasis, paragraphs, links, simple lists and tables. Layout and unsupported styles are discarded. Paste images separately.'))
  field.onpaste=e=>{
    e.preventDefault()
    raw=e.clipboardData.getData('text/html')
    field.value=e.clipboardData.getData('text/plain')
    if(!raw)ui.error.textContent='The clipboard has no HTML. Use Paste as plain text.'
    else ui.error.textContent=''
  }
  field.oninput=()=>{raw=null}
  ui.show()
}
export function writing(api){
  const tools={writingTools:palette,note:a=>annotate(a,'note'),comment:a=>annotate(a,'comment'),suggestion:a=>annotate(a,'suggestion'),
    bookmark:a=>annotate(a,'bookmark'),outline:a=>navigator(a,false),review:a=>navigator(a,true),revisions,
    rule:a=>block(a,'rule'),pageBreak:a=>block(a,'pageBreak'),characters,caseChange:changeCase,language,listSettings,
    officePaste:office,embed,source,
    task:({view})=>{
      const s=view.state,p=s.selection.$from
      if(!p.parent.isTextblock||p.parent.type.name==='pre')return
      const start=p.start()
      const tr=p.parent.firstChild?.type.name==='task'?s.tr.delete(start,start+1):s.tr.insert(start,s.schema.nodes.task.create())
      commit(view,tr)
    }}
  return Object.fromEntries(Object.entries(tools).map(([k,fn])=>[k,(s,d)=>{if(d)fn(api);return true}]))
}
export function taskView(api){
  return (node,view,pos)=>{
    const dom=button(node.attrs.checked?'☑':'☐',()=>{
      if(!view.editable||api.config().features.task===false||pos()==null)return
      commit(view,view.state.tr.setNodeAttribute(pos(),'checked',!node.attrs.checked))
    })
    dom.className='qt-task'
    dom.contentEditable='false'
    dom.setAttribute('role','checkbox')
    dom.setAttribute('aria-label','Task complete')
    dom.setAttribute('aria-checked',String(node.attrs.checked))
    return {dom,stopEvent:()=>true,ignoreMutation:()=>true}
  }
}
export function smartRules(enabled,allowed){
  const rules=[ellipsis,emDash,new InputRule(/\(c\)$/i,'©'),new InputRule(/\(tm\)$/i,'™'),new InputRule(/\(r\)$/i,'®')]
  const smart=rules.map(rule=>new InputRule(rule.match,(s,m,a,b)=>enabled()&&!s.selection.$from.parent.type.spec.code?rule.handler(s,m,a,b):null))
  for(const [pattern,type] of [[/\*\*([^*\n]+)\*\*$/,'bold'],[/(?:^|\s)_([^_\n]+)_$/,'italic'],[/~~([^~\n]+)~~$/,'strike']]){
    smart.push(new InputRule(pattern,(s,m,start,end)=>{
      if(!enabled()||!allowed(type)||s.selection.$from.parent.type.spec.code)return null
      const from=start+(/^\s/.test(m[0])?1:0)
      const mark=s.schema.marks[type]
      return s.tr.insertText(m[1],from,end).addMark(from,from+m[1].length,mark.create()).removeStoredMark(mark)
    }))
  }
  smart.push(new InputRule(/https?:\/\/[^\s<>]+ $/i,(s,m,start,end)=>{
    const href=legacyLink(m[0].trim())
    if(!enabled()||!allowed('link')||!href||s.selection.$from.parent.type.spec.code)return null
    return s.tr.insertText(' ',end).addMark(start,end,s.schema.marks.link.create({href})).removeStoredMark(s.schema.marks.link)
  }))
  return smart
}
