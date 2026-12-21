// Bound text before JSON.parse allocates the document. For short strings even
// the largest UTF-8 encoding of each UTF-16 code unit fits the budget.
const bytes = 32 * 1024 * 1024;
export function parseDocument(text) {
  if (
    text.length > bytes ||
    (text.length > bytes / 3 && new TextEncoder().encode(text).length > bytes)
  )
    throw new TypeError('Diagram or project exceeds 32 MiB');
  return JSON.parse(text);
}
