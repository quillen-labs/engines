// Stored as inert data. No navigation or resource fetch in the engine.
export function validLink(value) {
  if (
    typeof value !== 'string' ||
    value.length > 2048 ||
    /[\s\\\u0000-\u001f\u007f<>"\u202a-\u202e\u2066-\u2069]/u.test(value) ||
    /%(?:0a|0d|00)/i.test(value)
  )
    return false
  if (/^#[\w.:%=&-]+$/u.test(value)) return true
  if (/^mailto:[^@?]+@[^@?]+$/i.test(value)) return true
  if (!/^https?:\/\/[^/]/i.test(value)) return false
  try {
    const url = new URL(value)
    return !!url.hostname && !url.username && !url.password
  } catch {
    return false
  }
}
