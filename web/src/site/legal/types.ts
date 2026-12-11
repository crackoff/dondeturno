// Shape of a legal text. The layout (design/Legal.dc.html) shows: a summary card, then numbered sections.
// Inline markup inside any string: `[label](url)` for a link (a path starting with "/" is an in-app link) and
// `**bold**`.

/** A paragraph (string) or a bullet list (array of strings). */
export type Block = string | readonly string[]

export interface LegalSection {
  /** Anchor of the section (`#responsabilidad`). Same id in both languages. */
  id: string
  title: string
  body: readonly Block[]
}

export interface LegalContent {
  /** "En pocas palabras": three short points. */
  summary: readonly string[]
  sections: readonly LegalSection[]
}
