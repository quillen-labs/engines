import type {ComponentPropsWithoutRef,ForwardRefExoticComponent,RefAttributes} from 'react'

interface FieldOptions {
  allowCopy?:boolean
  copyLabel?:string
  copyMessages?:Partial<Record<'copied'|'empty'|'unavailable'|'failed',string>>
  wrapperClassName?:string
}
export type QuillenInputProps=ComponentPropsWithoutRef<'input'> & FieldOptions
export type QuillenTextareaProps=ComponentPropsWithoutRef<'textarea'> & FieldOptions & {
  /** Full plain-text draft for a textarea rendering only one section. */
  fullText?:string
}
export const QuillenInput:ForwardRefExoticComponent<QuillenInputProps & RefAttributes<HTMLInputElement>>
export const QuillenTextarea:ForwardRefExoticComponent<QuillenTextareaProps & RefAttributes<HTMLTextAreaElement>>
