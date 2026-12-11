import type { MessagesLike } from './core'
import type { LegalMessages } from './legal.es'

export const legalEn: MessagesLike<LegalMessages> = {
  'lang.label': 'Language',
  'lang.es': 'ES',
  'lang.en': 'EN',
  'docs.label': 'Legal documents',
  'doc.terms': 'Terms',
  'doc.privacy': 'Privacy',
  'doc.refunds': 'Refunds',
  'title.terms': 'Terms of Service',
  'title.privacy': 'Privacy Policy',
  'title.refunds': 'Refund Policy',
  'toc.label': 'On this page',
  'summary.title': 'In short',
  updated: ({ date }) => `Last updated: ${date}`,
  home: 'Back to home',
  contact: 'Contact',
  'banner.title': 'Translation.',
  'banner.text': 'The Spanish text is the one that governs; this English version is a translation for convenience.',
  'banner.link': 'Read the Spanish text',
}
