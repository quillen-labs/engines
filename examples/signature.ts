import { createEditor, type Editor, type EditorOptions } from '@quillen-labs/draw'

export function openPad(mount: HTMLElement, save: (png: Blob) => Promise<boolean>) {
  const close = () => pad.destroy()
  const options: EditorOptions = {
    preset: 'signature',
    onCancel: close,
    async onConfirm(png) {
      if (!(await save(png))) return false
      close()
      return true
    }
  }
  const pad = createEditor(mount, options)
  return pad
}

export function drawingOptions(openSignature: () => void): EditorOptions {
  return { onSignature: openSignature }
}

export function exportDrawing(editor: Editor) {
  const editable: string = editor.exportScene('json')
  const image: Promise<Blob> = editor.exportScene('png')
  return { editable, image }
}
