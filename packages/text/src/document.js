import {recordMarks} from './records.js'
import { Fragment, Schema, DOMParser, DOMSerializer } from 'prosemirror-model'
import { addListNodes } from 'prosemirror-schema-list'
import OrderedMap from 'orderedmap'
import {boundedTableMap,maxTableSlots} from './table-layout.js'
import {imageSpec,readBackground} from './images.js'
import {mediaSpec} from './av.js'
import {tables,addScope} from './tables.js'
import {textBlock,extraMarks} from './formats.js'

import {linkTarget} from './links.js'
export {linkTarget}

const block = (tag, content) => ({
  content, group: 'block', parseDOM: [{ tag }], toDOM: () => [tag, 0],
})
const mark = (...tags) => ({ parseDOM: tags.map(tag => ({ tag })), toDOM: () => [tags[0], 0] })
const nodeSpecs = addListNodes(OrderedMap.from({
    doc: { content:'block+',attrs:{background:{default:null},footnotes:{default:null},destinations:{default:null}} },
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

const blocksHTML=new WeakMap()
export function htmlOf(doc) {
  const html=[]
  // Reuse a single inert container for cache misses in a revision.
  let box
  doc.forEach(block=>{
    if(!blocksHTML.has(block)){
      box??=document.createElement('template').content.ownerDocument.createElement('div')
      blocksHTML.set(block,serialize(Fragment.from(block),box))
    }
    html.push(blocksHTML.get(block))
  })
  const content=html.join('')
  if(!doc.attrs.background)return content
  const wrapper=document.createElement('template')
  const section=wrapper.content.ownerDocument.createElement('section')
  section.dataset.qtBackground=JSON.stringify(doc.attrs.background)
  section.innerHTML=content
  return section.outerHTML
}
function serialize(content,box) {
  const inert=box.ownerDocument
  box.replaceChildren(DOMSerializer.fromSchema(schema).serializeFragment(content,{document:inert}))
  for (const table of box.querySelectorAll('table')) {
    addScope(table)
    const figure = inert.createElement('figure')
    figure.className = 'table'
    table.replaceWith(figure)
    figure.append(table)
  }
  return box.innerHTML
}

// Rich HTML can store a single paragraph directly inside a cell. Normalize
// only this documented case and thead grouping when comparing shapes.
function normalizeTables(root) {
  const inert=root.ownerDocument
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
  const areas=new Map()
  for (const cell of source.content.querySelectorAll('td,th')) {
    for (const attr of ['rowspan','colspan']) {
      if (cell.hasAttribute(attr) && !/^(?:[1-9]\d?|100)$/.test(cell.getAttribute(attr))) throw new Error('Unsupported draft span')
    }
    const table=cell.closest('table')
    const area=(areas.get(table)||0)+cell.colSpan*cell.rowSpan
    areas.set(table,area)
    if(area>maxTableSlots)throw Error('Unsupported draft table size')
  }
  for(const header of source.content.querySelectorAll('th[scope]')){
    if(!['row','col'].includes(header.scope))throw Error('Unsupported draft header scope')
  }
  normalizeTables(source.content)
  const outer=source.content.firstElementChild
  const wrapper=outer?.hasAttribute('data-qt-background')?outer:null
  const parsed=DOMParser.fromSchema(schema).parse(wrapper||source.content,{preserveWhitespace:true})
  const doc=wrapper?schema.topNodeType.create({background:readBackground(wrapper.dataset.qtBackground)},parsed.content):parsed
  doc.check()
  doc.descendants(node => {
    if (node.type === schema.nodes.table && boundedTableMap(node).problems) throw new Error('Unsupported draft table')
  })
  const copy = document.createElement('template')
  copy.innerHTML = htmlOf(doc)
  normalizeTables(copy.content)
  if (!source.content.isEqualNode(copy.content)) {
    throw new Error('Unsupported draft markup. Keep the original unchanged.')
  }
  return doc
}
