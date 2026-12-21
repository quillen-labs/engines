// Shared by link editing, stored HTML, clipboard conversion and media.
// Keep the original spelling, but reject ambiguous authorities and controls.
export function linkTarget(value) {
  if(typeof value!=='string'||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\\]/u.test(value))return null
  const raw=value.trim()
  if(/^(?:#[\w.-]+|tel:\+?[0-9().-]+)$/i.test(raw))return raw
  if(/\s|%(?:00|0a|0d)/i.test(raw))return null
  if(/^mailto:/i.test(raw)){
    if(!/^mailto:[^@/?#]+@[^@/?#]+(?:\?[^#]*)?$/i.test(raw))return null
    return URL.canParse(raw)?raw:null
  }
  const authority=/^https?:\/\/([^/?#]+)/i.exec(raw)?.[1]
  if(!authority||authority.includes('@'))return null
  try{
    const url=new URL(raw)
    return url.hostname&&!url.username&&!url.password?raw:null
  }catch{return null}
}
export const httpsTarget=value=>typeof value==='string'&&/^https:\/\//i.test(value)&&linkTarget(value)===value
