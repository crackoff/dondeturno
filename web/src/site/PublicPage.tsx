// Public page for signed-out visitors (design/Public.dc.html on desktop, design/PublicMobile.dc.html on phones):
// what DondeTurno is, how it works, "free forever", and the price of the only paid item (the school logo).
// Served at `/` for signed-out visitors and at `/precios` (same page, scrolled to the pricing section).
import { Link } from '@tanstack/react-router'
import { useEffect, type ReactElement, type ReactNode } from 'react'
import { useDocumentLang } from '@/i18n/locale'
import { siteT as t } from '@/i18n/site'
import { cx } from '@/lib/cx'
import { LEGAL_PATHS } from '@/lib/legalPaths'
import { useDocumentTitle } from '@/lib/useDocumentTitle'
import { AppIcon, IconArrowRight, IconCheck, IconInfinity } from '@/ui'
import { CONTACT_EMAIL } from './config'
import { PhoneMock } from './PhoneMock'

const wrap = 'mx-auto box-border w-full max-w-[1184px] px-6 md:px-8'
const primaryLink = 'flex items-center justify-center bg-ac text-acfg hover:text-acfg'

export function PublicPage(): ReactElement {
  useDocumentLang('es')
  useDocumentTitle(t('meta.title'))
  useMetaDescription(t('meta.description'))

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-tx">
      <Header />
      <main>
        <Hero />
        <HowItWorks />
        <Pricing />
        <FinalCta />
      </main>
      <div className="flex-1" />
      <Footer />
    </div>
  )
}

/** `/precios`: the pricing section of the public page on its own page, so pricing has a stable URL of its own. */
export function PricingPage(): ReactElement {
  useDocumentLang('es')
  useDocumentTitle(t('meta.pricingTitle'))
  useMetaDescription(t('meta.pricingDescription'))

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-tx">
      <Header />
      <main>
        <Pricing topLevel />
        <FinalCta />
      </main>
      <div className="flex-1" />
      <Footer />
    </div>
  )
}

/** Description meta tag of the page (the default one comes back on leave). */
function useMetaDescription(text: string): void {
  useEffect(() => {
    const el = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    if (!el) return
    const previous = el.content
    el.content = text
    return () => {
      el.content = previous
    }
  }, [text])
}

function Header(): ReactElement {
  return (
    <header className={cx(wrap, 'flex items-center gap-2.5 py-2.5 md:flex-wrap md:py-4')}>
      <Link to="/" aria-label={t('nav.home')} className="flex min-h-11 flex-1 items-center gap-2.5 text-tx hover:text-tx">
        <AppIcon size={36} className="max-md:size-8" />
        <span className="font-display text-base font-bold md:text-[17px]">DondeTurno</span>
      </Link>
      <Link to="/login" className="hidden h-11 items-center px-3 text-sm font-semibold text-tx2 md:flex">
        {t('nav.student')}
      </Link>
      <Link
        to="/escuela"
        className="box-border flex h-11 items-center rounded-xl border border-bd bg-sf px-3.5 text-sm font-semibold text-tx hover:text-tx md:px-4"
      >
        <span className="md:hidden">{t('nav.signInShort')}</span>
        <span className="hidden md:inline">{t('nav.signIn')}</span>
      </Link>
      <Link to="/escuela" className={cx(primaryLink, 'hidden h-11 rounded-xl px-4 text-sm font-semibold md:flex')}>
        {t('nav.register')}
      </Link>
    </header>
  )
}

function Check({ size = 16 }: { size?: number }): ReactElement {
  return <IconCheck size={size} strokeWidth={2.4} className="shrink-0 text-ac" />
}

function Hero(): ReactElement {
  return (
    <section className={cx(wrap, 'flex flex-wrap items-center gap-x-12 gap-y-0 pt-5 md:pt-12 md:pb-[72px]')}>
      <div className="min-w-0 flex-[999_1_480px]">
        <span className="inline-flex h-[30px] items-center gap-2 rounded-2xl bg-acs px-3 text-[13px] font-semibold text-ac md:h-8">
          <IconInfinity size={16} />
          {t('hero.badge')}
        </span>
        <h1 className="m-0 mt-4 max-w-[620px] text-4xl leading-[1.06] font-bold md:mt-[18px] md:text-[54px] md:leading-[1.04]">{t('hero.title')}</h1>
        <p className="m-0 mt-3.5 max-w-[540px] text-base leading-normal text-tx2 md:mt-[18px] md:text-lg">
          {t('hero.text.lead')}
          <span className="hidden md:inline">{t('hero.text.more')}</span>.
        </p>
        <div className="mt-[22px] flex flex-col md:mt-7 md:flex-row md:flex-wrap md:items-center md:gap-x-5 md:gap-y-2">
          <Link to="/escuela" className={cx(primaryLink, 'h-[54px] gap-2 rounded-[14px] px-6 text-base font-semibold')}>
            {t('hero.cta')}
            <IconArrowRight size={18} />
          </Link>
          <Link to="/login" className="flex h-12 items-center justify-center text-[15px] font-semibold md:h-11">
            {t('hero.student')}
          </Link>
        </div>
        <ul className="m-0 mt-1 flex list-none flex-wrap justify-center gap-x-4 gap-y-1.5 p-0 text-[13px] text-tx2 md:mt-[22px] md:justify-start md:gap-x-5 md:gap-y-2 md:text-sm">
          {(['hero.trust.1', 'hero.trust.2', 'hero.trust.3'] as const).map((k) => (
            <li key={k} className="flex items-center gap-1.5">
              <Check size={15} />
              {t(k)}
            </li>
          ))}
        </ul>
      </div>
      <div className="mx-auto mt-7 mb-9 md:my-0">
        <PhoneMock label={t('phone.label')} />
      </div>
    </section>
  )
}

function HowItWorks(): ReactElement {
  const steps = [
    { n: '1', title: t('how.1.title'), text: t('how.1.text') },
    { n: '2', title: t('how.2.title'), text: t('how.2.text') },
    { n: '3', title: t('how.3.title'), text: t('how.3.text') },
  ]
  return (
    <section className="border-y border-bd bg-sf">
      <div className={cx(wrap, 'pt-8 pb-[34px] md:pt-14 md:pb-[60px]')}>
        <h2 className="m-0 text-[26px] leading-[1.15] font-bold md:text-[32px]">{t('how.title')}</h2>
        <ol className="m-0 mt-5 flex list-none flex-col gap-5 p-0 md:mt-6 md:flex-row md:flex-wrap">
          {steps.map((s) => (
            <li
              key={s.n}
              className="box-border flex min-w-0 items-start gap-3.5 md:flex-[1_1_280px] md:flex-col md:gap-0 md:rounded-2xl md:border md:border-bd md:bg-bg md:px-[22px] md:pt-[22px] md:pb-6"
            >
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-acs text-[15px] font-bold text-ac"
              >
                {s.n}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="m-0 mt-1.5 text-lg leading-tight font-semibold md:mt-4 md:text-[19px]">{s.title}</h3>
                <p className="m-0 mt-1 text-[15px] leading-normal text-tx2 md:mt-1.5">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function Pricing({ topLevel = false }: { topLevel?: boolean }): ReactElement {
  const Title = topLevel ? 'h1' : 'h2'
  const features = ['free.f1', 'free.f2', 'free.f3', 'free.f4', 'free.f5', 'free.f6'] as const
  return (
    <section id="precios" aria-labelledby="precios-title" className={cx(wrap, 'scroll-mt-4 px-4 pt-9 pb-2 md:px-8 md:pt-16 md:pb-16')}>
      <div className="px-2 md:px-0">
        <Title id="precios-title" className="m-0 text-[26px] leading-[1.15] font-bold md:text-[32px]">
          {t('free.title')}
        </Title>
        <p className="m-0 mt-2.5 max-w-[640px] text-[15px] leading-normal text-tx2 md:text-[17px]">{t('free.text')}</p>
      </div>
      <div className="mt-5 flex flex-wrap items-stretch gap-3.5 md:mt-7 md:gap-5">
        <div className="box-border flex min-w-0 flex-[999_1_520px] flex-col gap-4 rounded-[20px] border-[1.5px] border-ac bg-sf px-5 pt-[22px] pb-5 md:gap-5 md:px-7 md:pt-[26px] md:pb-7">
          <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
            <div className="min-w-0 flex-[1_1_240px]">
              <div className="text-sm font-semibold text-ac">{t('free.name')}</div>
              <div className="mt-1 flex items-baseline gap-2.5">
                <span className="font-display text-[44px] leading-none font-bold md:text-5xl">{t('free.price')}</span>
                <span className="text-[15px] text-tx2 md:text-base">{t('free.forever')}</span>
              </div>
            </div>
            <span className="text-sm text-tx2">{t('free.noCard')}</span>
          </div>
          <div className="h-px bg-bd" />
          <ul className="m-0 grid list-none gap-x-6 gap-y-2.5 p-0 text-[15px] leading-[1.4] md:grid-cols-[repeat(auto-fit,minmax(240px,1fr))] md:gap-y-3">
            {features.map((k) => (
              <li key={k} className="flex items-start gap-2.5">
                <Check size={18} />
                {t(k)}
              </li>
            ))}
          </ul>
          <Link
            to="/escuela"
            className={cx(primaryLink, 'h-[50px] rounded-xl text-[15px] font-semibold md:h-12 md:self-start md:px-[22px]')}
          >
            {t('free.cta')}
          </Link>
        </div>

        <div className="box-border flex min-w-0 flex-[1_1_320px] flex-col gap-3.5 rounded-[20px] border border-bd bg-sf px-5 pt-5 pb-[22px] md:gap-4 md:px-6 md:pt-[26px] md:pb-[26px]">
          <div className="flex items-center gap-2.5">
            <div className="flex-1 text-sm font-semibold text-tx2">{t('logo.label')}</div>
            <span className="rounded-[10px] bg-sf2 px-2.5 py-[3px] text-xs font-semibold text-tx2">{t('logo.optional')}</span>
          </div>
          <div className="flex items-center gap-3.5 md:block">
            <div className="min-w-0 flex-1">
              <h3 className="m-0 text-xl leading-tight font-semibold md:text-[22px] md:leading-[1.2]">{t('logo.title')}</h3>
              <div className="mt-1 flex items-baseline gap-1.5 md:mt-1.5">
                <span className="font-display text-2xl leading-[1.1] font-bold md:text-[28px]">{t('logo.price')}</span>
                <span className="text-sm text-tx2">{t('logo.perYear')}</span>
              </div>
            </div>
            <LogoExample />
          </div>
          <p className="m-0 text-sm leading-normal text-tx2">{t('logo.text')}</p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[13px] leading-[1.45] text-tx2">
            {(['logo.fact.cosmetic', 'logo.fact.support', 'logo.fact.renewal', 'logo.fact.refund', 'logo.fact.lapse'] as const).map((k) => (
              <Fact key={k}>{t(k)}</Fact>
            ))}
          </ul>
          <p className="m-0 text-[13px] leading-[1.45] text-tx3">{t('logo.tax')}</p>
        </div>
      </div>
    </section>
  )
}

function Fact({ children }: { children: ReactNode }): ReactElement {
  return (
    <li className="flex items-start gap-2.5">
      <span aria-hidden="true" className="mt-[7px] size-[5px] shrink-0 rounded-[3px] bg-tx3" />
      <span>{children}</span>
    </li>
  )
}

/** "NR" tile → example logo, as in the paid card of the design. */
function LogoExample(): ReactElement {
  return (
    <div className="flex items-center justify-center gap-2 rounded-[14px] bg-sf2 p-2.5 md:mt-4 md:gap-3.5 md:p-3.5">
      <span
        aria-hidden="true"
        className="flex size-10 items-center justify-center rounded-xl bg-[#0A6E69] text-sm font-bold text-white md:size-12 md:rounded-[14px] md:text-[17px]"
      >
        NR
      </span>
      <IconArrowRight size={16} strokeWidth={2} className="text-tx3 md:size-5" />
      <svg
        viewBox="0 0 64 64"
        role="img"
        aria-label={t('logo.example')}
        className="block size-10 rounded-xl md:size-12 md:rounded-[14px]"
      >
        <rect width="64" height="64" fill="#0E2A47" />
        <circle cx="46" cy="18" r="7" fill="#F5A524" />
        <path d="M30 11v30h19z" fill="#FFFFFF" />
        <path d="M26 18 13 41h13z" fill="#9FD3E6" />
        <path d="M12 45h40l-5 6H17z" fill="#FFFFFF" />
        <path d="M0 55c4 0 4-3 8-3s4 3 8 3 4-3 8-3 4 3 8 3 4-3 8-3 4 3 8 3 4-3 8-3 4 3 8 3v9H0z" fill="#1C7FB5" />
      </svg>
    </div>
  )
}

function FinalCta(): ReactElement {
  return (
    <section className={cx(wrap, 'px-4 pt-5 pb-8 md:px-8 md:pt-0 md:pb-16')}>
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5 rounded-[20px] bg-acs px-5 py-6 md:rounded-3xl md:px-10 md:py-9">
        <div className="min-w-0 flex-[1_1_420px]">
          <h2 className="m-0 text-2xl leading-[1.15] font-bold md:text-[30px]">{t('final.title')}</h2>
          <p className="m-0 mt-2 text-[15px] leading-normal text-tx2 md:text-base">{t('final.text')}</p>
        </div>
        <Link
          to="/escuela"
          className={cx(primaryLink, 'h-[54px] w-full gap-2 rounded-[14px] px-6 text-base font-semibold whitespace-nowrap md:w-auto')}
        >
          {t('hero.cta')}
          <IconArrowRight size={18} />
        </Link>
      </div>
    </section>
  )
}

const footerLink = 'flex h-11 items-center font-medium text-tx2'

function Footer(): ReactElement {
  return (
    <footer className="border-t border-bd">
      <nav
        aria-label={t('footer.nav')}
        className={cx(wrap, 'flex flex-wrap items-center gap-x-5 pt-2 pb-6 text-[13px] text-tx3 md:gap-x-6 md:pt-[22px] md:pb-[26px]')}
      >
        <span className="order-last basis-full pt-1 md:order-none md:flex-[1_1_200px] md:basis-auto md:pt-0">{t('footer.copy')}</span>
        <Link to="/precios" className={footerLink}>
          {t('footer.pricing')}
        </Link>
        <Link to={LEGAL_PATHS.es.terms} className={footerLink}>
          {t('footer.terms')}
        </Link>
        <Link to={LEGAL_PATHS.es.privacy} className={footerLink}>
          {t('footer.privacy')}
        </Link>
        <Link to={LEGAL_PATHS.es.refunds} className={footerLink}>
          {t('footer.refunds')}
        </Link>
        <a href={`mailto:${CONTACT_EMAIL}`} className={footerLink}>
          {CONTACT_EMAIL}
        </a>
        <Link to="/login" className={footerLink}>
          {t('footer.student')}
        </Link>
        <Link to="/escuela" className={cx(footerLink, 'hidden md:flex')}>
          {t('footer.signIn')}
        </Link>
      </nav>
    </footer>
  )
}
