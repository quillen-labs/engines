import type {Graph,Node,Edge,Data} from './core.js'
export interface Program extends Data {runtimeVersion:1;nodes:Omit<Node,'position'>[];edges:Edge[]}
export type Input=Graph|Program
export type Variables=Record<string,boolean|number|string>
export interface Turn extends Data {node:{id:string;type:string;data:Data};choices:Edge[];variables:Variables;ended:boolean;paused:boolean;history:unknown[]}
export interface Runtime {
  snapshot():Turn;choose(id:string):Turn;back(single?:boolean):Turn;save():Data;restore(save:Data):Turn
  seek(index:number):Turn;restart():Turn;pause():Turn;resume():Turn;step(id?:string):Turn;override(values:Variables):Turn
}
export interface Chapter extends Graph {id:string;title:string}
export interface TestResult extends Data {status:string}
export function chaptersOf(graph:Graph):Chapter[]
export function newChapter(title:string):Chapter
export function withChapters(graph:Graph,items:Chapter[]):Graph
export function compileChapters(graph:Graph):{program:Graph;origins:Map<string,unknown>}
export function projectCoverage(coverage:Data,origins:Map<string,unknown>):Data
export function testsFor(graph:Input):Data[]
export function withTests(graph:Graph,cases:Data[]):Graph
export function diagnose(graph:Input,options?:Data):Array<{level:string;message:string}>
export function exportRuntime(graph:Graph,options?:Data):Program
export function exploreScenario(graph:Input,options?:Data):Data & {complete:boolean;coverage:Data}
export function testFromPath(graph:Input,path:unknown,name:string,options?:Data):Data
export function createRuntime(graph:Input,options?:Data):Runtime
export function scenario(graph:Input,start?:string,initial?:Variables):Runtime
export function compareStates(before:Variables,after:Variables):Array<{key:string;before:unknown;after:unknown}>
export function explainChoice(edge:Edge,state:Variables,custom?:Map<string,unknown>):Data
export function recordPlaythrough(graph:Input,turn:Turn,options?:Data):Data
export function replayPlaythrough(graph:Input,test:Data,options?:Data):TestResult
export function collectCoverage(graph:Input,results:TestResult[]):Data
export function runTestSuite(graph:Input,cases?:Data[],options?:Data):{results:TestResult[];coverage:Data}
