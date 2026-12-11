import { describe, expect, it } from 'vitest'
import { legalEn } from '@/i18n/legal.en'
import { legalEs } from '@/i18n/legal.es'
import { siteEs } from '@/i18n/site.es'
import { LOCALES, type Locale } from '@/i18n/core'
import { LEGAL_DOCS, LEGAL_PATHS, legalPath, type LegalDoc } from '@/lib/legalPaths'
import { CONTACT_EMAIL, LEGAL_UPDATED, LOGO_PRICE_LABEL, LOGO_PRICE_USD, PENDING_OWNER, REFUND_DAYS, SELLER, SMS_PER_NUMBER_PER_DAY } from '../config'
import { formatLegalDate } from './date'
import { LEGAL_CONTENT } from './index'
import { parseInline } from './parseInline'
import type { Block, LegalContent } from './types'

/** Every string of a document: summary and sections. */
function strings(c: LegalContent): string[] {
  const body = c.sections.flatMap((s) => [s.title, ...s.body.flatMap((b: Block) => (typeof b === 'string' ? [b] : [...b]))])
  return [...c.summary, ...body]
}

function text(lang: Locale, doc: LegalDoc): string {
  return strings(LEGAL_CONTENT[lang][doc]).join('\n')
}

describe('parseInline', () => {
  it('returns plain text as one part', () => {
    expect(parseInline('Sin marcas.')).toEqual([{ kind: 'text', text: 'Sin marcas.' }])
  })

  it('splits links, bold and code', () => {
    expect(parseInline('Mirá la [política](/privacidad), **ahora** y `código`.')).toEqual([
      { kind: 'text', text: 'Mirá la ' },
      { kind: 'link', text: 'política', href: '/privacidad' },
      { kind: 'text', text: ', ' },
      { kind: 'bold', text: 'ahora' },
      { kind: 'text', text: ' y ' },
      { kind: 'code', text: 'código' },
      { kind: 'text', text: '.' },
    ])
  })

  it('keeps external and mailto links as they are', () => {
    expect(parseInline('[Paddle](https://www.paddle.com/legal/terms) y [correo](mailto:a@b.co)')).toEqual([
      { kind: 'link', text: 'Paddle', href: 'https://www.paddle.com/legal/terms' },
      { kind: 'text', text: ' y ' },
      { kind: 'link', text: 'correo', href: 'mailto:a@b.co' },
    ])
  })

  it('leaves a lone marker alone', () => {
    expect(parseInline('2 * 3 y [texto] sin link')).toEqual([{ kind: 'text', text: '2 * 3 y [texto] sin link' }])
  })
})

describe('legal paths', () => {
  it('has one distinct path per document and language', () => {
    const all = LOCALES.flatMap((l) => LEGAL_DOCS.map((d) => legalPath(d, l)))
    expect(all).toHaveLength(6)
    expect(new Set(all).size).toBe(6)
  })

  it('uses the URLs given to Paddle', () => {
    expect(LEGAL_PATHS.es).toEqual({ terms: '/terminos', privacy: '/privacidad', refunds: '/reembolsos' })
    expect(LEGAL_PATHS.en).toEqual({ terms: '/en/terms', privacy: '/en/privacy', refunds: '/en/refunds' })
  })
})

describe('legal texts', () => {
  it.each(LEGAL_DOCS)('%s: Spanish and English have the same sections, in the same order', (doc) => {
    const es = LEGAL_CONTENT.es[doc]
    const en = LEGAL_CONTENT.en[doc]
    expect(en.sections.map((s) => s.id)).toEqual(es.sections.map((s) => s.id))
    expect(en.summary).toHaveLength(es.summary.length)
  })

  it.each(LEGAL_DOCS)('%s: each section has the same paragraphs and lists in both languages', (doc) => {
    const shape = (c: LegalContent) => c.sections.map((s) => s.body.map((b) => (typeof b === 'string' ? 'p' : `ul${b.length}`)))
    expect(shape(LEGAL_CONTENT.en[doc])).toEqual(shape(LEGAL_CONTENT.es[doc]))
  })

  it.each(LEGAL_DOCS)('%s: ids are unique anchors and nothing is empty', (doc) => {
    for (const lang of LOCALES) {
      const c = LEGAL_CONTENT[lang][doc]
      const ids = c.sections.map((s) => s.id)
      expect(new Set(ids).size).toBe(ids.length)
      for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9-]*$/)
      expect(c.summary.length).toBeGreaterThan(0)
      for (const s of strings(c)) expect(s.trim()).not.toBe('')
    }
  })

  it('internal links lead to a legal page in the same language', () => {
    for (const lang of LOCALES) {
      const valid = new Set<string>(Object.values(LEGAL_PATHS[lang]))
      for (const doc of LEGAL_DOCS) {
        for (const s of strings(LEGAL_CONTENT[lang][doc])) {
          for (const part of parseInline(s)) {
            if (part.kind === 'link' && part.href.startsWith('/')) expect(valid.has(part.href), `${lang}/${doc}: ${part.href}`).toBe(true)
          }
        }
      }
    }
  })

  it('nothing is left half-marked', () => {
    for (const lang of LOCALES) {
      for (const doc of LEGAL_DOCS) {
        for (const s of strings(LEGAL_CONTENT[lang][doc])) {
          const plain = parseInline(s)
            .filter((p) => p.kind === 'text')
            .map((p) => p.text)
            .join('')
          expect(plain, `${lang}/${doc}: ${s}`).not.toMatch(/\*\*|\]\(|`/)
        }
      }
    }
  })

  it.each(LOCALES)('%s: Terms state the decisions of the launch', (lang) => {
    const terms = text(lang, 'terms')
    expect(terms).toContain(`USD ${LOGO_PRICE_USD}`)
    expect(terms).toContain(String(SMS_PER_NUMBER_PER_DAY))
    expect(terms).toContain('Paddle')
    expect(terms).toContain('Montevideo')
    expect(terms).toContain('17.250')
    expect(terms).toContain('18.331')
  })

  it.each(LOCALES)('%s: Privacy names the sub-processors', (lang) => {
    const privacy = text(lang, 'privacy')
    for (const name of ['Twilio', 'Cloudflare', 'Paddle']) expect(privacy).toContain(name)
  })

  it.each(LOCALES)('%s: the Terms name the seller', (lang) => {
    expect(text(lang, 'terms')).toContain(SELLER[lang])
  })

  it('has a Spanish text that governs and a translation', () => {
    expect(legalEs['banner.title']).toBe('Texto en español.')
    expect(legalEn['banner.title']).toBe('Translation.')
    expect(legalEn['banner.text']).toContain('Spanish')
  })
})

describe('what still waits for the owner', () => {
  it('lists the seller line while it is a placeholder', () => {
    const pending = /PENDIENTE|PENDING/.test(SELLER.es + SELLER.en)
    expect(PENDING_OWNER.includes('seller line')).toBe(pending)
  })

  it('lists the contact email while it is a placeholder', () => {
    expect(PENDING_OWNER.includes('contact email')).toBe(CONTACT_EMAIL.endsWith('.invalid'))
  })

  it('has an email that looks like one', () => {
    expect(CONTACT_EMAIL).toMatch(/^[^\s@]+@[^\s@]+\.[a-z]+$/)
  })
})

describe('date', () => {
  it('prints the update date in each language', () => {
    expect(LEGAL_UPDATED).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(formatLegalDate('2026-12-10', 'es')).toBe('10 de diciembre de 2026')
    expect(formatLegalDate('2026-12-10', 'en')).toBe('December 10, 2026')
  })
})

describe('the public page and the legal pages agree on the price', () => {
  it('writes the price before tax, with the tax on top', () => {
    expect(LOGO_PRICE_LABEL.es).toBe('USD 79 / año + IVA')
    expect(LOGO_PRICE_LABEL.en).toBe('USD 79 / year + VAT')
  })

  it('prints the same price on the public page', () => {
    expect(siteEs['logo.price']).toBe(`USD ${LOGO_PRICE_USD}`)
    expect(`${siteEs['logo.price']} ${siteEs['logo.perYear']}`).toBe(LOGO_PRICE_LABEL.es)
    expect(siteEs['meta.pricingDescription']).toContain(LOGO_PRICE_LABEL.es)
  })

  it.each(LOCALES)('%s: the Terms and the Refund policy print the price label and say it excludes tax', (lang) => {
    for (const doc of ['terms', 'refunds'] as const) {
      const t = text(lang, doc)
      expect(t, `${lang}/${doc}`).toContain(LOGO_PRICE_LABEL[lang])
      expect(t, `${lang}/${doc}`).toMatch(lang === 'es' ? /El precio no incluye impuestos/ : /The price does not include taxes/)
    }
  })

  it.each(LOCALES)('%s: the Terms say Paddle adds the tax and shows it before payment', (lang) => {
    expect(text(lang, 'terms')).toMatch(lang === 'es' ? /Paddle suma el impuesto que corresponda en el país del comprador/ : /Paddle adds the tax due in the buyer’s country/)
  })
})

describe('refund window', () => {
  it('is inside the 14 to 90 days Paddle asks of sellers', () => {
    expect(REFUND_DAYS).toBeGreaterThanOrEqual(14)
    expect(REFUND_DAYS).toBeLessThanOrEqual(90)
  })

  it.each(LOCALES)('%s: the Refund policy and the Terms state the window', (lang) => {
    for (const doc of ['refunds', 'terms'] as const) expect(text(lang, doc)).toContain(`${REFUND_DAYS} ${lang === 'es' ? 'días' : 'days'}`)
  })

  it('the public page states the window too', () => {
    expect(siteEs['logo.fact.refund']).toContain(`${REFUND_DAYS} días`)
  })

  it('nothing says "no refunds" (Paddle rejects it)', () => {
    const all = [...LEGAL_DOCS.map((d) => text('es', d)), ...LEGAL_DOCS.map((d) => text('en', d)), ...Object.values(siteEs)]
    for (const s of all) expect(s).not.toMatch(/no tiene reembolso|sin reembolsos?|todas las ventas son definitivas|no refunds?|all sales (are )?final/i)
  })
})
