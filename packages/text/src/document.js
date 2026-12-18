import {recordMarks} from './records.js'
import { Schema, DOMParser, DOMSerializer } from 'prosemirror-model'
import { addListNodes } from 'prosemirror-schema-list'
import OrderedMap from 'orderedmap'
import { TableMap } from 'prosemirror-tables'
import {imageSpec,readBackground} from './images.js'
import {mediaSpec} from './av.js'
import {tables,addScope} from './tables.js'
import {textBlock,extraMarks} from './formats.js'

export function linkTarget(value) {
  const raw = value.trim()
  if(/^(?:#[\w.-]+|tel:\+?[0-9().-]+)$/i.test(raw))return raw
  if (!/^(https?:\/\/|mailto:)/i.test(raw) || /[\s\u0000-\u001f]/.test(raw)) return null
  try {
    const url = new URL(raw)
    if (url.protocol === 'mailto:' && !url.pathname.includes('@')) return null
    return raw
  } catch { return null }
}

const block = (tag, content) => ({
  content, group: 'block', parseDOM: [{ tag }], toDOM: () => [tag, 0],
})
const mark = (...tags) => ({ parseDOM: tags.map(tag => ({ tag })), toDOM: () => [tags[0], 0] })
const nodeSpecs = addListNodes(OrderedMap.from({
    doc: { content:'block+',attrs:{background:{default:null},footnotes:{default:null}} },
    paragraph:textBlock('p'),
    heading:textBlock('h',true),
    pre:{...block('pre','text*'),marks:'',code:true,defining:true,parseDOM:[{tag:'pre',preserveWhitespace:'full'}]},
    blockquote: { ...block('blockquote', 'block+'), defining: true },
    text: { group: 'inline' },
    rule:{group:'block',atom:true,parseDOM:[{tag:'hr'}],toDOM:()=>['hr']},
    pageBreak:{group:'block',atom:true,parseDOM:[{tag:'div[data-qt-break]'}],toDOM:()=>['div',{'data-qt-break':'page'}]},
    task:{inline:true,group:'inline',atom:true,attrs:{checked:{default:false}},parseDOM:[{tag:'span[data-qt-task]',getAttrs:e=>({checked:e.dataset.qtTask==='true'})}],
      toDOM:n=>['span',{'data-qt-task':String(n.attrs.checked)},n.attrs.checked?'☑':'☐']},
    hard_break: { inline: true, group: 'inline', selectable: false,
      parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
    image:imageSpec(false),inlineImage:imageSpec(true),media:mediaSpec,
    savedEmbed:{group:'block',atom:true,attrs:{url:{}},parseDOM:[{tag:'figure[data-qt-embed]',getAttrs:e=>{
      const url=e.dataset.qtEmbed
      return /^https:\/\//.test(url)&&linkTarget(url)?{url}:false
    }}],toDOM:node=>['figure',{'class':'qt-embed','data-qt-embed':node.attrs.url},'Embedded media · '+new URL(node.attrs.url).hostname]},
  }), 'paragraph block*', 'block').append(tables)
const listItem=nodeSpecs.get('list_item')
const ordered=nodeSpecs.get('ordered_list')
const lists=nodeSpecs.update('ordered_list',{...ordered,attrs:{...ordered.attrs,reversed:{default:false}},
  parseDOM:[{tag:'ol',getAttrs:e=>({order:e.hasAttribute('start')?Number(e.getAttribute('start')):1,reversed:e.hasAttribute('reversed')})}],
  toDOM:n=>['ol',{start:n.attrs.order===1?null:n.attrs.order,reversed:n.attrs.reversed?'reversed':null},0]})
export const schema = new Schema({
  nodes: lists.update('list_item',{...listItem,attrs:{itemId:{default:null}},
    toDOM:node=>['li',{'data-list-item-id':node.attrs.itemId},0]}),
  marks: {
    ...recordMarks,...extraMarks,
    link: {
      attrs: { href: {} }, inclusive: false,
      parseDOM: [{ tag: 'a[href]', getAttrs(element) {
        const href = linkTarget(element.getAttribute('href'))
        return href ? { href } : false
      } }],
      toDOM: node => ['a', { href: node.attrs.href }, 0],
    },
    bold: mark('strong', 'b'), italic: mark('em', 'i'),
    underline: mark('u'), strike: mark('s', 'del'),
  },
})

export function htmlOf(doc) {
  // Serializing an image in a live document can invoke a host URL handler.
  const inert=document.createElement('template').content.ownerDocument
  const box = inert.createElement('div')
  box.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content,{document:inert}))
  for (const table of box.querySelectorAll('table')) {
    addScope(table)
    const figure = inert.createElement('figure')
    figure.className = 'table'
    table.replaceWith(figure)
    figure.append(table)
  }
  if(doc.attrs.background){
    const wrapper=inert.createElement('section')
    wrapper.dataset.qtBackground=JSON.stringify(doc.attrs.background)
    wrapper.append(...box.childNodes)
    box.append(wrapper)
  }
  return box.innerHTML
}

// CKEditor can store a single paragraph directly inside a cell. Normalize
// only this documented case and thead grouping when comparing shapes.
function normalizeTables(root) {
  for (const table of root.querySelectorAll('table')) {
    addScope(table)
    if (table.parentElement?.tagName !== 'FIGURE') {
      const wrapper = table.ownerDocument.createElement('figure')
      wrapper.className = 'table'
      table.replaceWith(wrapper)
      wrapper.append(table)
    }
    if (table.tHead && !table.tHead.attributes.length && table.tBodies.length) {
      table.tBodies[0].prepend(...table.tHead.childNodes)
      table.tHead.remove()
    }
    for (const row of table.rows) {
      for (const cell of row.cells) {
        if (!cell.querySelector('p,h1,h2,h3,h4,h5,h6,pre,ul,ol,table,figure,blockquote')) {
          const p = cell.ownerDocument.createElement('p')
          p.append(...cell.childNodes)
          cell.append(p)
        }
      }
    }
  }
}

export const plainSchema = new Schema({nodes: {
  doc: {content:'paragraph+'}, paragraph: {...block('p','text*'), marks:''}, text:{group:'inline'}
}})
export function plainDoc(text) {
  return plainSchema.node('doc',null,text.split(/\r\n?|\n/).map(line =>
    plainSchema.node('paragraph',null,line ? plainSchema.text(line) : null)))
}

// Accept only documents whose markup this prototype can reproduce. This
// is a fidelity check for standalone drafts, not a vault migration path.
export function readDraft(html) {
  if (!html) return schema.topNodeType.createAndFill()
  const source = document.createElement('template')
  source.innerHTML = html
  for (const cell of source.content.querySelectorAll('td,th')) {
    for (const attr of ['rowspan','colspan']) {
      if (cell.hasAttribute(attr) && !/^(?:[1-9]\d?|100)$/.test(cell.getAttribute(attr))) throw new Error('Unsupported draft span')
    }
  }
  for(const header of source.content.querySelectorAll('th[scope]')){
    if(!['row','col'].includes(header.scope))throw Error('Unsupported draft header scope')
  }
  normalizeTables(source.content)
  const outer=source.content.firstElementChild
  const wrapper=outer?.hasAttribute('data-qt-background')?outer:null
  const parsed=DOMParser.fromSchema(schema).parse(wrapper||source.content,{preserveWhitespace:true})
  const doc=wrapper?schema.topNodeType.create({background:readBackground(wrapper.dataset.qtBackground)},parsed.content):parsed
  doc.descendants(node => {
    if (node.type === schema.nodes.table && TableMap.get(node).problems) throw new Error('Unsupported draft table')
  })
  const copy = document.createElement('template')
  copy.innerHTML = htmlOf(doc)
  normalizeTables(copy.content)
  if (!source.content.isEqualNode(copy.content)) {
    throw new Error('Unsupported draft markup. Keep the original unchanged.')
  }
  return doc
}
