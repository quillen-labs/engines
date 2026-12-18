export type Mode='rich'|'plain'|'input'|'textarea'
export interface DocumentSnapshot {html:string;footnotes?:unknown}
export interface CompatibilityReport {version:1;format:string;status:'normalized'|'preserved'|'editable'|'blocked';features:string[];normalizations:string[];limitations:string[]}
export interface Settings {
  toolbar?:string|string[]|false; readOnly?:boolean;disabled?:boolean;panels?:string[]
  theme?:Record<string,unknown>;layout?:Record<string,unknown>;features?:Record<string,boolean>
  compatibility?:{format:'native'|'ckeditor5';extended?:boolean;unsupported?:'reject'}
  [option:string]:unknown
}
export interface EditorOptions extends Settings {
  mode?:Mode;value?:string;html?:string;attribution?:boolean|string;label?:string;maxLength?:number
  onChange?:(value:string)=>void;onDocumentChange?:(doc:DocumentSnapshot)=>void
  onConfigChange?:(settings:Settings)=>void;onFocus?:(event:FocusEvent)=>void;onBlur?:(event:FocusEvent)=>void
}
export interface Editor {
  element:HTMLElement;root:HTMLElement;configure(options:Settings):void;getConfig():Settings
  setToolbar(value:Settings['toolbar']):void;refreshImages():void;flush():Promise<unknown>
  getDocument?():DocumentSnapshot;setDocument?(doc:DocumentSnapshot):void
  execute?(action:string,...args:unknown[]):unknown;getCompatibilityReport():CompatibilityReport|null
  getValue():string;getText():string;getHTML():string;setValue(text:string):void;focus():void;destroy():void
}
export function createEditor(mount:HTMLElement,options?:EditorOptions):Editor
export function resolveConfig(options?:EditorOptions):Settings
export function inspectHTML(html:string,options?:EditorOptions):CompatibilityReport
export function exportHTML(fragment:string|DocumentSnapshot,settings:Settings,faces?:string):string
export const fonts:string[],blocks:Record<string,string>,imageFields:string[],mediaFields:string[],tableFields:string[]
export const tools:Readonly<Record<string,string>>,profiles:Readonly<Record<string,string>>,contextTools:Readonly<Record<string,string>>,themeRules:Record<string,unknown>
