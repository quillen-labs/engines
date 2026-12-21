import {Copy,NotebookPen,MessageSquare,PencilLine,PanelRightOpen,Omega,Minimize,ListTree,Bookmark,Smile,CaseSensitive,Languages,ListChecks,ListOrdered,Minus,BetweenHorizontalStart,CodeXml,Wrench} from 'lucide'
import {Rows3,Columns3,TableRowsSplit,TableColumnsSplit,TableCellsMerge,TableCellsSplit,TableProperties,Grid2X2,Trash2,ArrowUpFromLine,ArrowDownFromLine,ArrowLeftFromLine,ArrowRightFromLine,PanelTop,PanelLeft,SquarePen,ImageMinus,AudioLines,Video,Paintbrush,Highlighter,PaintBucket,Palette,Superscript,Subscript,Code,RemoveFormatting,AlignLeft,AlignRight,AlignCenter,AlignJustify,Pilcrow,IndentIncrease,IndentDecrease,ListRestart,ClipboardPaste,Search,Keyboard,Maximize,Scan,Wallpaper,Ellipsis,ChevronDown,X,Settings2,FileDown,TableCellsSplit as Split} from 'lucide'
const extra = {copyAll:Copy,writingTools:Wrench,note:NotebookPen,comment:MessageSquare,suggestion:PencilLine,review:PanelRightOpen,toolbox:Settings2,maximize:Maximize,restore:Minimize,outline:ListTree,bookmark:Bookmark,symbols:Omega,emoji:Smile,caseChange:CaseSensitive,language:Languages,task:ListChecks,listSettings:ListOrdered,rule:Minus,pageBreak:BetweenHorizontalStart,source:CodeXml,embed:Video,rowBefore:ArrowUpFromLine,rowAfter:ArrowDownFromLine,columnBefore:ArrowLeftFromLine,columnAfter:ArrowRightFromLine,merge:TableCellsMerge,split:TableCellsSplit,headerRow:PanelTop,headerColumn:PanelLeft,deleteRow:TableRowsSplit,deleteColumn:TableColumnsSplit,deleteTable:Trash2,tableStyle:TableProperties,cellStyle:Grid2X2,editCaption:PencilLine,editImage:SquarePen,removeImage:ImageMinus,editMedia:Settings2,removeMedia:Trash2,downloadMedia:FileDown,audio:AudioLines,video:Video,paint:Paintbrush,highlight:Highlighter,color:Palette,sup:Superscript,sub:Subscript,code:Code,clear:RemoveFormatting,left:AlignLeft,right:AlignRight,center:AlignCenter,justify:AlignJustify,paragraph:Pilcrow,firstLine:IndentIncrease,hanging:IndentDecrease,noIndent:ListRestart,paste:ClipboardPaste,find:Search,help:Keyboard,fullscreen:Maximize,focus:Scan,background:Wallpaper,more:Ellipsis,down:ChevronDown,close:X}
// Original 24-unit line icons. Each is paired with an accessible text label.
const paths = {
  table: 'M3 4h18v16H3zM3 9h18M3 14h18M9 4v16M15 4v16',
  image: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M17 8a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  settings: 'M3 7h5m5 0h8M3 17h8m5 0h5M13 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M16 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  undo: 'M8 5 3 10l5 5M3 10h12a5 5 0 0 1 0 10h-4',
  redo: 'M16 5l5 5-5 5M21 10H9a5 5 0 0 0 0 10h4',
  bold: 'M6 4h7a4 4 0 1 1 0 8H6zm0 8h8a4 4 0 1 1 0 8H6z',
  italic: 'M11 4h9M4 20h9M15 4 9 20',
  underline: 'M6 3v8a6 6 0 1 0 12 0V3M4 21h16',
  strike: 'M17 7c-.8-5-11-5-11 0 0 2 1 3 3 4m6 2c2 1 3 2 3 4 0 5-11 5-12 0M3 12h18',
  link: 'M10 14l4-4M7 10 5 12a5 5 0 0 0 7 7l2-2M10 7l2-2a5 5 0 0 1 7 7l-2 2',
  bullets: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  numbers: 'M10 6h11M10 12h11M10 18h11M3 5l2-1v5M3 14c1-2 4-1 3 1l-3 4h4',
  indent: 'M3 5h18M3 19h18M11 10h10M11 14h10M3 9l3 3-3 3',
  outdent: 'M3 5h18M3 19h18M11 10h10M11 14h10M6 9l-3 3 3 3',
  quote: 'M3 13q0-6 7-8v3q-4 1-4 4h4v7H3zM14 13q0-6 7-8v3q-4 1-4 4h4v7h-7z',
  moon: 'M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
}

export function icon(name) {
  if(extra[name])return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+extra[name].map(([tag,props])=>'<'+tag+' '+Object.entries(props).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')+'</svg>'
  return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
    (name === 'bold' ? 2.8 : 1.85) + '" stroke-linecap="round" stroke-linejoin="round"><path d="' + paths[name] + '"/></svg>'
}
