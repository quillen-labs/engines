import type {ReactElement} from 'react'
import type {Data,Graph,Node,Edge} from './core.js'
type Props={label:string;value:string;change:(value:string)=>void}
export function Field(props:Props & {multi?:boolean;[prop:string]:unknown}):ReactElement
export function Options(props:Props & {choices:unknown[]}):ReactElement
export function Scalar(props:{value:unknown;label?:string;change:Function}):ReactElement
export function Variables(props:{graph:Graph;commit:(graph:Graph)=>void}):ReactElement
export function Rules(props:{items?:Data[];state:Data;change:Function;effect?:boolean;depth?:number}):ReactElement
export function ScenarioFields(props:{graph:Graph;item:Node|Edge;link?:boolean;patch:Function;setResource?:Function}):ReactElement|null
