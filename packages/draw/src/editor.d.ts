import type { Scene, Shape, Command, Viewport, HistoryOptions, TextStyle, Ink } from './core.js'
import type { ExportOptions } from './renderer.js'
export type DrawTheme='light'|'dark'
export interface InkProfile { width?:number; stroke?:string; ink?:Partial<Ink> }
export interface EditorOptions {
  /** The full editor's signature button asks the host to open a pad. */
  onSignature?: () => void | Promise<void>
  /** Receives the signature's transparent PNG. Return false or reject to allow retry. */
  onConfirm?: (png: Blob) => void | boolean | Promise<void | boolean>
  /** The signature pad's close button asks the host to dismiss it. */
  onCancel?: () => void | Promise<void>
  /** Explicit override changes only. null resumes the host theme. */
  onThemeOverrideChange?:(value:DrawTheme|null)=>void
  text?: Partial<TextStyle>
  profiles?: { pen?: InkProfile; brush?: InkProfile }
  initial?:Scene|string; title?:string; ui?:boolean; attribution?:boolean|string; theme?:string; themeOverride?:DrawTheme|null
  preset?:'signature'|'preview'|string; readOnly?:boolean; stylusOnly?:boolean; brush?:Record<string,unknown>
  snapping?:'off'|'objects'|'grid'; history?:HistoryOptions; onChange?:(scene:Scene)=>void
  onError?:(error:Error)=>void; onSave?:(json:string)=>void|boolean|Promise<void|boolean>
}
export interface Editor {
  readonly ready: Promise<void>
  resetBrush(): void
  setTextStyle(settings: Partial<TextStyle>): void
  commitText(): void
  cancelText(): void
  getScene():Scene; serialize():string; flushSync():string; flush():Promise<string>
  loadScene(input:string|Scene,options?:{discard?:boolean}):void; importScene(input:string|Scene,options?:{discard?:boolean}):void; isDirty():boolean
  getState():Record<string,unknown> & {
    theme:DrawTheme; hostTheme:DrawTheme; themeOverride:DrawTheme|null
    tool:string; profiles:Record<'pen'|'brush', InkProfile>; textStyle:TextStyle; editingText:boolean; editingLabel:boolean
  }; execute(action:Command):boolean; clear():boolean
  setSnapping(value:'off'|'objects'|'grid'):void; replaceElements(elements:Shape[]):boolean
  undo():boolean; redo():boolean; setTool(name:string):void; activate(name:string):void
  setBrush(settings:Record<string,unknown>):void; setStylusOnly(v:boolean):void
  setEraser(v:{size?:number;partial?:boolean}):void; select(ids:string[]):void
  getSelection():string[]; selectAll():void; setViewport(view:Viewport):void
  zoomToFit():void; zoomToSelection():void; zoom(factor:number):void; toggleGrid():void
  setReadOnly(v:boolean):void; setTheme(theme:string):void; setThemeOverride(theme:DrawTheme|null):void; destroy():void
  exportScene(format?:'png',opts?:ExportOptions):Promise<Blob>; exportScene(format:'json'):string
  subscribe(cb:(state:Record<string,unknown>)=>void):()=>void; unsubscribe(cb:Function):void
  copy?():unknown; cut?():unknown; paste?(value?:string):unknown; copyStyle?():unknown; pasteStyle?():unknown
}
export function createEditor(container:HTMLElement,options?:EditorOptions):Editor
