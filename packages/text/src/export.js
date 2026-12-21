import {httpsTarget} from './links.js'
import {readableNotes} from './records.js'
import {readFragment} from './compat.js'
import {htmlOf} from './document.js'
import {drawImage,paintBackground,validImage} from './images.js'
import {player} from './av.js'
import {styleTable} from './tables.js'
import {defaults,validateLayout,paragraphCSS,paragraph,clean,family} from './formats.js'

// Build a portable, script-free reading copy from the canonical schema.
export function exportHTML(fragment,settings,faces='',resolvedImages) {
  // Reading copies may be built directly from persisted settings without
  // creating an editor first. Validate everything interpolated into CSS.
  if(typeof faces!=='string'||/<\/style/i.test(faces))throw Error('Invalid font stylesheet.')
  const {fontSize=defaults.fontSize,lineHeight=defaults.lineHeight,indent=defaults.indent,gap=defaults.gap,padding=defaults.padding}=settings.layout??{}
  validateLayout({fontSize,lineHeight,indent,gap,padding})
  const p=clean(settings.paragraphDefaults??{},{...paragraph,preset:[1,192],font:family})
  const snapshot=typeof fragment==='string'?{html:fragment}:fragment
  const {doc}=readFragment(snapshot.html,{...settings,footnotes:snapshot.footnotes??settings.footnotes})
  const template=document.createElement('template')
  template.innerHTML=htmlOf(doc)
  const box=template.content,container=box.querySelector('section[data-qt-background]')||box
  const figures=[...container.querySelectorAll('figure.image,span.image,figure[data-qt-media]')]
  let i=0
  doc.descendants(node=>{
    if(['image','inlineImage'].includes(node.type.name)){
      let attrs=node.attrs
      // Only a host-supplied, complete set of approved raster data may
      // replace references in a portable reading copy. Never fetch here.
      if(resolvedImages!==undefined&&/^(dvimg:\/\/|asset:)/.test(attrs.src)){
        const src=resolvedImages.get(attrs.src)
        if(!validImage(src)||!src.startsWith('data:'))throw Error('Missing or invalid export image.')
        attrs={...attrs,src}
      }
      const image=drawImage(attrs,node)
      if(node.attrs.imageLink){
        const link=document.createElement('a'),frame=image.querySelector('.qt-frame')
        link.setAttribute('href',node.attrs.imageLink)
        frame.replaceWith(link)
        link.append(frame)
        image.removeAttribute('title')
      }
      figures[i++].replaceWith(image)
    }
    if(node.type.name==='media'){
      const a=node.attrs
      const media=player(a,null,[],true).dom
      if(a.src.startsWith('asset:'))media.textContent=(a.options.title||a.kind)+' · stored in host app'
      figures[i++].replaceWith(media)
      // Set remote sources only after adoption into the inert template.
      if(httpsTarget(a.src))media.querySelector(a.kind).setAttribute('src',a.src)
    }
  })
  for(const card of container.querySelectorAll('figure[data-qt-embed]')){
    const link=document.createElement('a')
    link.setAttribute('href',card.dataset.qtEmbed)
    link.textContent=card.textContent
    card.replaceChildren(link)
    delete card.dataset.qtEmbed
  }
  for(const t of container.querySelectorAll('table')){
    styleTable(t,JSON.parse(t.dataset.qt||'{}'))
    for(const cell of t.querySelectorAll('[data-colwidth]')){
      const widths=cell.dataset.colwidth.split(',').map(Number)
      if(widths.every(Number.isFinite))cell.style.width=widths.reduce((x,y)=>x+y,0)+'px'
    }
  }
  // IDs live only on the standalone reading copy, never on a host page.
  for(const block of container.querySelectorAll('[data-qt-destination]')){
    block.id=block.dataset.qtDestination
    delete block.dataset.qtDestination
  }
  readableNotes(container,doc.attrs.footnotes)
  const article=box.ownerDocument.createElement('article')
  if(doc.attrs.background){
    const backdrop=document.createElement('div')
    backdrop.className='background'
    paintBackground(backdrop,doc.attrs.background)
    article.append(backdrop)
  }
  article.append(...container.childNodes)
  return `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QuillenText draft</title>
  <style>${faces}*{box-sizing:border-box}article{display:flow-root;max-width:45em;margin:auto;position:relative;isolation:isolate;padding:min(6vw,${padding}px);font:${fontSize}px/${lineHeight} "${p.font||'Source Serif 4'}",serif;white-space:pre-wrap;overflow-wrap:anywhere}
  .background{position:absolute;inset:0;z-index:-1}p{margin:0 0 ${gap}px}article>p{${paragraphCSS({indent,...p})}}blockquote{border-left:3px solid #146a59;margin:1.4em 0;padding-left:1em;font-style:italic}
  [data-qt-break]{break-after:page} [data-qt-task]{margin-inline-end:.4em}
  @media print{.print-illustration{break-before:page;break-after:page;float:none!important;margin:auto!important;max-height:95vh}.print-illustration img{max-height:90vh;object-fit:contain!important}article{max-width:none;padding:0}figure,table{break-inside:avoid}h1,h2,h3{break-after:avoid}}
  pre,code{font-family:"JetBrains Mono",monospace;white-space:pre-wrap}
  [data-variant=title]{font-size:2.4em;font-weight:700}[data-variant=subtitle]{font-size:1.3em;font-style:italic}
  table{width:100%;border-collapse:collapse}td,th{border:1px solid #aaa;padding:6px;vertical-align:top}td p,th p{margin:0}figure{margin:1em auto}figure.table{overflow:auto}
  table[data-border=none] :is(th,td){border:none}table[data-border=rows] :is(th,td){border-inline:none}table[data-border=strong] :is(th,td){border:2px solid}
  th,.qt-striped tr:nth-child(even)>td{background:#e8f1ed}.qt-caption{display:block;font-size:.85em}video,audio{max-width:100%}</style>${article.outerHTML}`
}
