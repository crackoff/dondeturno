// Terms, Privacy and Refund policy in the Legal layout (design/Legal.dc.html, LegalMobile.dc.html).
// One page per document and language, each with its own URL (src/lib/legalPaths.ts); the tabs and the ES / EN switch are links.
import { Link } from '@tanstack/react-router'
import type { ReactElement } from 'react'
import { LOCALES, type Locale } from '@/i18n/core'
import { useDocumentLang } from '@/i18n/locale'
import { legalT } from '@/i18n/legal'
import { cx } from '@/lib/cx'
import { LEGAL_DOCS, legalPath, type LegalDoc } from '@/lib/legalPaths'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { AppIcon, IconNotice } from '@/ui'
import { CONTACT_EMAIL, LEGAL_UPDATED } from '../config'
import { formatLegalDate } from './date'
import { Inline } from './inline'
import { LEGAL_CONTENT, type Block } from './index'

function Blocks({ blocks }: { blocks: readonly Block[] }): ReactElement {
  return (
    <>
      {blocks.map((b, i) =>
        typeof b === 'string' ? (
          <p key={i} className="m-0 mt-3 text-base leading-[1.65] text-tx2">
            <Inline text={b} />
          </p>
        ) : (
          <ul key={i} className="m-0 mt-3 list-disc pl-[22px] text-base leading-[1.65] text-tx2">
            {b.map((item, j) => (
              <li key={j} className="mt-1">
                <Inline text={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </>
  )
}

export function LegalPage({ doc, lang }: { doc: LegalDoc; lang: Locale }): ReactElement {
  const t = legalT(lang)
  const content = LEGAL_CONTENT[lang][doc]
  const title = t(`title.${doc}`)
  useDocumentLang(lang)
  useDocumentTitle(`${title} · DondeTurno`)

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-tx">
      <header className="border-b border-bd bg-sf">
        <div className="mx-auto box-border flex max-w-[1104px] items-center gap-3 py-2 pr-4 pl-5 md:px-8 md:py-2.5">
          <Link to="/" aria-label="DondeTurno" className="flex min-h-11 items-center gap-2.5 text-tx hover:text-tx">
            <AppIcon size={32} />
            <span className="font-display text-base font-bold">DondeTurno</span>
          </Link>
          <div className="flex-1" />
          <div role="group" aria-label={t('lang.label')} className="flex gap-0.5 rounded-xl bg-sf2 p-[3px]">
            {LOCALES.map((l) => (
              <Link
                key={l}
                to={legalPath(doc, l)}
                lang={l}
                aria-current={l === lang ? 'page' : undefined}
                className={cx(
                  'flex h-[38px] min-w-12 items-center justify-center rounded-[9px] px-3 text-[13px] font-semibold',
                  l === lang ? 'bg-sf text-tx shadow-[0_1px_2px_rgba(0,0,0,0.12)] hover:text-tx' : 'bg-transparent text-tx2',
                )}
              >
                {t(`lang.${l}`)}
              </Link>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto box-border w-full max-w-[1104px] px-5 pt-5 pb-10 md:px-8 md:pt-8 md:pb-[72px]">
        {lang === 'en' && (
          <div role="note" className="flex items-start gap-2.5 rounded-xl border border-wbd bg-wbg px-3.5 py-3 text-sm leading-[1.45] text-wtx">
            <IconNotice size={18} className="mt-px shrink-0" />
            <span>
              <strong className="mr-1.5 font-semibold">{t('banner.title')}</strong>
              {t('banner.text')}{' '}
              <Link to={legalPath(doc, 'es')} lang="es" className="font-semibold text-wtx underline hover:text-wtx">
                {t('banner.link')}
              </Link>
            </span>
          </div>
        )}

        <nav aria-label={t('docs.label')} className="mt-6 flex flex-wrap gap-2">
          {LEGAL_DOCS.map((d) => (
            <Link
              key={d}
              to={legalPath(d, lang)}
              aria-current={d === doc ? 'page' : undefined}
              className={cx(
                'flex h-11 items-center rounded-xl border px-4 text-sm font-semibold',
                d === doc ? 'border-ac bg-acs text-ac hover:text-ac' : 'border-bd bg-sf text-tx2',
              )}
            >
              {t(`doc.${d}`)}
            </Link>
          ))}
        </nav>

        <h1 className="m-0 mt-6 text-[32px] leading-[1.08] font-bold md:text-[44px]">{title}</h1>
        <p className="m-0 mt-2.5 text-sm leading-[1.4] text-tx3">{t('updated', { date: formatLegalDate(LEGAL_UPDATED, lang) })}</p>

        <div className="mt-6 flex flex-wrap items-start gap-6 md:mt-9 md:gap-x-16 md:gap-y-8">
          <aside
            aria-label={t('toc.label')}
            className="box-border flex-[1_1_100%] rounded-2xl border border-bd bg-sf px-4 pt-3.5 pb-2.5 md:max-w-[280px] md:flex-[1_1_220px] md:rounded-none md:border-0 md:bg-transparent md:p-0"
          >
            <div className="mb-1.5 text-xs font-semibold tracking-[0.04em] text-tx3 uppercase">{t('toc.label')}</div>
            {content.sections.map((s, i) => (
              <a key={s.id} href={`#${s.id}`} className="flex min-h-9 items-center gap-2.5 text-sm leading-[1.3] text-tx2 hover:text-ac">
                <span className="w-[18px] shrink-0 text-tx3 tabular-nums">{i + 1}</span>
                <span>{s.title}</span>
              </a>
            ))}
          </aside>

          <article className="min-w-0 max-w-[700px] flex-[999_1_480px]">
            <div className="rounded-2xl border border-bd bg-sf px-5 pt-[18px] pb-5">
              <div className="text-[15px] font-semibold">{t('summary.title')}</div>
              <ul className="m-0 mt-2 list-disc pl-[22px] text-[15px] leading-[1.65] text-tx2">
                {content.summary.map((b, i) => (
                  <li key={i} className="mt-1">
                    <Inline text={b} />
                  </li>
                ))}
              </ul>
            </div>

            {content.sections.map((s, i) => (
              <section key={s.id} id={s.id} className="mt-8 scroll-mt-4 md:mt-10">
                <h2 className="m-0 text-xl leading-[1.25] font-semibold md:text-[22px]">
                  <span className="mr-2.5 font-medium text-tx3">{i + 1}.</span>
                  {s.title}
                </h2>
                <Blocks blocks={s.body} />
              </section>
            ))}
          </article>
        </div>
      </main>

      <div className="flex-1" />
      <footer className="border-t border-bd">
        <div className="mx-auto box-border flex max-w-[1104px] flex-wrap items-center gap-x-6 px-5 pt-2 pb-4 text-[13px] text-tx3 md:px-8">
          <span className="flex-[1_1_180px]">© 2026 DondeTurno</span>
          {LEGAL_DOCS.map((d) => (
            <Link key={d} to={legalPath(d, lang)} className="flex min-h-11 items-center font-medium text-tx2">
              {t(`doc.${d}`)}
            </Link>
          ))}
          <a href={`mailto:${CONTACT_EMAIL}`} className="flex min-h-11 items-center font-medium text-tx2">
            {CONTACT_EMAIL}
          </a>
          <Link to="/" className="flex min-h-11 items-center font-medium text-tx2">
            {t('home')}
          </Link>
        </div>
      </footer>
    </div>
  )
}
