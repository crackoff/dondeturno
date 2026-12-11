// Texts around the legal documents (layout of design/Legal.dc.html). The documents themselves live in src/site/legal/.
// Spanish is the source catalog: legal.en.ts must have the same keys.
export const legalEs = {
  'lang.label': 'Idioma',
  'lang.es': 'ES',
  'lang.en': 'EN',
  'docs.label': 'Documentos legales',
  'doc.terms': 'Términos',
  'doc.privacy': 'Privacidad',
  'doc.refunds': 'Reembolsos',
  'title.terms': 'Términos y condiciones',
  'title.privacy': 'Política de privacidad',
  'title.refunds': 'Política de reembolsos',
  'toc.label': 'En esta página',
  'summary.title': 'En pocas palabras',
  updated: ({ date }: { date: string }) => `Última actualización: ${date}`,
  home: 'Volver al inicio',
  contact: 'Contacto',
  'banner.title': 'Texto en español.',
  'banner.text': 'Este es el texto que rige. Hay una traducción al inglés.',
  'banner.link': 'Ver en inglés',
}

export type LegalMessages = typeof legalEs
