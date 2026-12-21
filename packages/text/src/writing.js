import {button,commit,el,popupForm} from './ui.js'
import {icon} from './icons.js'
import {annotate,navigator} from './review.js'
import {legacyLink} from './compat.js'
import {annotatedRanges} from './records.js'
import {InputRule,ellipsis,emDash} from 'prosemirror-inputrules'
import {TextSelection} from 'prosemirror-state'

export const writingLabels={
  writingTools:'Writing tools',note:'Footnote',comment:'Comment',suggestion:'Suggest a change',review:'Review and notes',
  outline:'Document outline',bookmark:'Bookmark',symbols:'Symbols',emoji:'Emoji',
  caseChange:'Change case',language:'Text language',task:'Task checkbox',listSettings:'List properties',
  rule:'Horizontal line',pageBreak:'Page break',source:'Edit HTML',embed:'Media link card',
}
const groups=[
  ['Navigate and review',['outline','bookmark','note','comment','suggestion','review']],
  ['Insert',['symbols','emoji','task','rule','pageBreak','embed']],
  ['Edit',['caseChange','language','listSettings','source']],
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
      if(key==='pageBreak')b.append(el('small','','Start a new printed or PDF page'))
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
const symbols={
  'Punctuation':'— – … “ ” ‘ ’ « » • ‣ ⁂',
  'Typography':'§ ¶ † ‡ © ® ™ ° ′ ″ ✓ ✗ ★ ♡ ● ◆',
  'Currency':'€ £ ¥ ₹ $ ₩ ₽ ₴ ₿',
  'Mathematics':'± × ÷ ≠ ≤ ≥ ∞ √ ∑ π α β Ω ¼ ½ ¾ ∫ ≈ ∆',
  'Arrows':'→ ← ↔ ↑ ↓ ↗ ↘ ⇒ ⇔',
}
const emoji={
  'Faces':'😀 😄 🙂 😂 🤔 🥳 🥹 😍 😭 😎 🙃 🤗 😴',
  'People':'🙌 👍 👏 🤝 👩🏽‍💻 👨‍👩‍👧‍👦 ✍️ 👋 🙏',
  'Nature':'🐈 🐕 🌿 🌸 🌲 🌞 🌙 🌊 🌈',
  'Objects':'🎉 💡 ❤️ ⭐ 📌 ✅ ⚠️ 📝 📚 🔖 🎨 🎵',
}
function glyphs({root,view},catalog){
  const ui=popupForm(root,catalog===symbols?'Symbols':'Emoji',v=>commit(view,view.state.tr.insertText(v.value)),'Insert')
  const search=ui.field('search','Search categories or characters','search')
  const field=ui.field('value','Characters','text','',{required:true})
  const names={'§':'section','¶':'paragraph','—':'em dash','–':'en dash','…':'ellipsis','©':'copyright','®':'registered','™':'trademark','€':'euro','£':'pound','¥':'yen','→':'right','←':'left','∞':'infinity','❤️':'heart','👍':'thumbs up','😀':'smile'}
  for(const [name,items] of Object.entries(catalog)){
    const section=el('section'),grid=el('div','qt-glyphs')
    for(const symbol of items.split(' ')){
      const b=button(symbol,()=>{field.value+=symbol;field.focus()})
      b.title=names[symbol]||name
      b.dataset.search=[name,b.title,symbol].join(' ').toLowerCase()
      grid.append(b)
    }
    section.append(el('strong','',name),grid)
    ui.body.append(section)
  }
  search.oninput=()=>{
    for(const section of ui.body.querySelectorAll('section')){
      for(const b of section.querySelectorAll('button'))b.hidden=!b.dataset.search.includes(search.value.trim().toLowerCase())
      section.hidden=!section.querySelector('button:not([hidden])')
    }
  }
  ui.show()
  search.focus()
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
  const {view}=api,state=view.state
  const current=state.selection.node?.type.name==='savedEmbed'?state.selection.node:null
  const ui=popupForm(api.root,'Media link card',v=>{
    if(!/^https:\/\//.test(v.url)||!legacyLink(v.url))throw Error('Enter an HTTPS address.')
    if(!view.editable||view.state.doc!==state.doc||api.config().features.embed===false)throw Error('Reopen the link card.')
    if(current)commit(view,state.tr.setNodeAttribute(state.selection.from,'url',v.url))
    else block(api,'savedEmbed',{url:v.url})
  },current?'Update link':'Insert')
  ui.field('url','Media page address','url',current?.attrs.url||'',{required:true})
  ui.body.append(el('small','','Stores a link without contacting the provider. For playback, insert audio or video instead.'))
  ui.show()
}
function source(api){
  const ui=popupForm(api.root,'Edit HTML',v=>{
    const doc=api.parse(v.html)
    const marks=d=>JSON.stringify(annotatedRanges(d).map(r=>[r.type,r.mark.attrs,d.textBetween(r.from,r.to)]))
    if(marks(doc)!==marks(api.view.state.doc))throw Error('Use Review and notes to change marked text or records.')
    const references=doc=>{
      const refs=[doc.attrs.background?.src,doc.attrs.destinations]
      doc.descendants(n=>{
        if(n.attrs.src)refs.push(n.attrs.src,n.attrs.options?.poster)
        if(n.attrs.captionRuns)refs.push(n.attrs.captionRuns)
        if(n.attrs.legacy)refs.push(n.attrs.legacy)
      })
      return JSON.stringify(refs)
    }
    if(references(doc)!==references(api.view.state.doc))throw Error('Use the image and media tools to change assets.')
    api.replace(doc)
  })
  const field=ui.field('html','Editable HTML','textarea',api.value(),{rows:12,spellcheck:false})
  field.classList.add('qt-source')
  ui.body.append(el('small','','Only supported document markup can be applied. Changes can be undone.'))
  ui.show()
}
export function writing(api){
  const tools={writingTools:palette,note:a=>annotate(a,'note'),comment:a=>annotate(a,'comment'),suggestion:a=>annotate(a,'suggestion'),
    bookmark:a=>annotate(a,'bookmark'),outline:a=>navigator(a,false),review:a=>navigator(a,true),
    rule:a=>block(a,'rule'),pageBreak:a=>block(a,'pageBreak'),symbols:a=>glyphs(a,symbols),emoji:a=>glyphs(a,emoji),caseChange:changeCase,language,listSettings,
    embed,source,
    task:({view,issue})=>{
      const s=view.state,p=TextSelection.between(s.selection.$from,s.selection.$to).$from
      if(!p.parent.isTextblock||!p.parent.type.allowsMarkType(s.schema.marks.bold)||!p.parent.canReplaceWith(0,0,s.schema.nodes.task))
        return issue('task','Place the cursor in a regular paragraph to add a task.')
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
    dom.onmousedown=e=>e.preventDefault()
    dom.onkeydown=e=>{
      if(e.key===' '||e.key==='Enter'){e.preventDefault();const start=pos();dom.click();view.nodeDOM(start)?.focus()}
    }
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
