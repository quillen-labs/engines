import type {ReactElement,Ref,CSSProperties} from 'react'
import type {Graph,Data,Point,Edge} from './core.js'
export interface Selection {nodes:string[];edges:string[]}
export interface FlowHandle {
  add(type:string,position?:Point):void;focus(id:string):void;center():void;select(selection:Selection):void
  connect(connection:Data):void;flush():unknown;rename(id:string):void
  resetZoom():Promise<boolean>;zoomIn():Promise<boolean>;zoomOut():Promise<boolean>;fit():Promise<boolean>
  exportImage(format:'png'|'svg'):Promise<Blob>
}
export interface QuillenFlowProps {
  ref?:Ref<FlowHandle>;initial?:Graph|string;value?:Graph;onChange?:(graph:Graph)=>void|boolean
  readOnly?:boolean;types?:Data;extensions?:Data;palette?:string[];labels?:Record<string,string>
  presentation?:string;embedded?:boolean;legacy?:boolean
  style?:CSSProperties;bare?:boolean;attribution?:boolean|string;dark?:boolean;selection?:Selection
  onSelection?:(s:Selection)=>void;active?:string;visited?:string[];breakpoints?:string[];grid?:boolean
  overview?:boolean;onError?:(error:Error)=>void;onConnectEdge?:(edge:Edge)=>unknown
  onViewChange?:(v:Point & {zoom:number})=>void;defaultViewport?:Point & {zoom:number}
  defaultRoute?:string;guides?:boolean;scopedKeys?:boolean;collapsed?:string[];coverage?:Data
}
export function ShapeGlyph(props:{type:string;preview?:boolean;dashed?:boolean;outline?:CSSProperties;radius?:number}):ReactElement
export function QuillenFlow(props:QuillenFlowProps):ReactElement
export default QuillenFlow
