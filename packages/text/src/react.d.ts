import type {ReactElement,Ref} from 'react'
import type {Editor,EditorOptions,Settings} from './editor.js'
export interface QuillenTextProps extends Pick<EditorOptions,'onChange'|'onDocumentChange'|'onConfigChange'|'onFocus'|'onBlur'|'value'> {
  options?:EditorOptions;settings?:Settings;ref?:Ref<Editor>;className?:string;onKeyDown?:(event:KeyboardEvent)=>void
}
export function QuillenText(props:QuillenTextProps):ReactElement
