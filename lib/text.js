/**
 * Content helpers: turn one message's content blocks into plain text.
 */

/**
 * Plain text of a content array, ignoring non-text blocks.
 * @param {unknown} content - a message's `content`.
 * @returns {string} the concatenated text.
 */
export function contentText(content) {
  if (typeof content === 'string') return content
  if (content === null || typeof content !== 'object') return ''
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block !== null && typeof block === 'object' && block.type === 'text'
      && typeof block.text === 'string')
    .map(block => block.text)
    .join('')
}
