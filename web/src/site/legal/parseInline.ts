// Splits the inline markup of the legal texts: `[label](url)`, `**bold**` and `code`.

const TOKEN = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\)|`[^`]+`)/g
const LINK = /^\[([^\]]+)\]\(([^)\s]+)\)$/

export type InlinePart =
  | { kind: 'text'; text: string }
  | { kind: 'bold'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'link'; text: string; href: string }

/** Splits a string into text, bold, code and link parts. */
export function parseInline(text: string): InlinePart[] {
  const parts: InlinePart[] = []
  for (const piece of text.split(TOKEN)) {
    if (!piece) continue
    const link = LINK.exec(piece)
    if (link) parts.push({ kind: 'link', text: link[1] ?? '', href: link[2] ?? '' })
    else if (piece.startsWith('**') && piece.endsWith('**') && piece.length > 4) parts.push({ kind: 'bold', text: piece.slice(2, -2) })
    else if (piece.startsWith('`') && piece.endsWith('`') && piece.length > 2) parts.push({ kind: 'code', text: piece.slice(1, -1) })
    else parts.push({ kind: 'text', text: piece })
  }
  return parts
}
