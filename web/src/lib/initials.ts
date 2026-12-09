const SMALL_WORDS = /^(de|del|la|las|los|el|y|da|do|dos|das|e)$/i

/**
 * Two-letter monogram.
 * person: first and last word ("Laura Martín" → "LM", "Ana María Pérez" → "AP").
 * place:  last two words ("Club de Remo Delta" → "RD", "Náutico Ribera" → "NR").
 */
export function initials(name: string, mode: 'person' | 'place' = 'person'): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => /\p{L}/u.test(w) && !SMALL_WORDS.test(w))
  const letters = words.map((w) => Array.from(w)[0] ?? '')
  let pick = letters
  if (letters.length > 2) {
    pick = mode === 'person' ? [letters[0] ?? '', letters[letters.length - 1] ?? ''] : letters.slice(-2)
  }
  return pick.join('').toLocaleUpperCase()
}
