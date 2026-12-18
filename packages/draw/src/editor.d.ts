import type { Scene, Shape, Command, Viewport, HistoryOptions } from './core.js'
import type { ExportOptions } from './renderer.js'
export interface EditorOptions {
  initial?:Scene|string; title?:string; ui?:boolean; attribution?:boolean|string; theme?:string
  preset?:'signature'|'preview'|string; readOnly?:boolean; stylusOnly?:boolean; brush?:Record<string,unknown>
  snapping?:'off'|'objects'|'grid'; history?:HistoryOptions; onChange?:(scene:Scene)=>void
  onError?:(error:Error)=>void; onSave?:(json:string)=>void|boolean|Promise<void|boolean>
}
export interface Editor {
  getScene():Scene; serialize():string; flushSync():string; flush():Promise<string>
  loadScene(input:string|Scene):void; importScene(input:string|Scene):void; isDirty():boolean
  getState():Record<string,unknown>; execute(action:Command):boolean; clear():boolean
  setSnapping(value:'off'|'objects'|'grid'):void; replaceElements(elements:Shape[]):boolean
  undo():boolean; redo():boolean; setTool(name:string):void; activate(name:string):void
  setBrush(settings:Record<string,unknown>):void; setStylusOnly(v:boolean):void
  setEraser(v:{size?:number;partial?:boolean}):void; select(ids:string[]):void
  getSelection():string[]; selectAll():void; setViewport(view:Viewport):void
  zoomToFit():void; zoomToSelection():void; zoom(factor:number):void; toggleGrid():void
  setReadOnly(v:boolean):void; setTheme(theme:string):void; destroy():void
  exportScene(format?:'png',opts?:ExportOptions):Promise<Blob>; exportScene(format:'json'):string
  subscribe(cb:(state:Record<string,unknown>)=>void):()=>void; unsubscribe(cb:Function):void
  copy?():unknown; cut?():unknown; paste?(value?:string):unknown; copyStyle?():unknown; pasteStyle?():unknown
}
export function createEditor(container:HTMLElement,options?:EditorOptions):Editor
