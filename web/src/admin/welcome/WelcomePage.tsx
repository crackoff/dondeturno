// Primeros pasos (AdminWelcome, AdminMobileWelcome): where a new school lands after registering. Three steps,
// each done once the school has an activity, a schedule, a student; the school link to copy; free forever.
import { Link } from '@tanstack/react-router'
import { useState, type ReactElement } from 'react'
import { schoolT as t } from '@/i18n/school'
import { cx } from '@/lib/cx'
import { IconChevronRight, IconPlus, toast } from '@/ui'
import { AdminPageHeader } from '../AdminLayout'
import { useActivities, useSchedules, useStudents } from '../api'
import { useAdmin } from '../common'

type StepTo = '/admin/$slug/actividades' | '/admin/$slug/horarios' | '/admin/$slug/estudiantes'

interface Step {
  title: string
  text: string
  textMobile: string
  cta: string
  to: StepTo
  done: boolean
}

function IconShield(): ReactElement {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-tx3">
      <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  )
}

function IconCopy(): ReactElement {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9" />
    </svg>
  )
}

/** "dondeturno.app/g/yoga-malvin" with a copy button. */
function useCopyLink(url: string): { copied: boolean; copy: () => void } {
  const [copied, setCopied] = useState(false)
  const copy = (): void => {
    navigator.clipboard
      ?.writeText(url)
      .then(() => setCopied(true))
      .catch(() => toast(url))
  }
  return { copied, copy }
}

export function WelcomePage(): ReactElement {
  const { membership, slug, isAdmin } = useAdmin()
  const activities = useActivities(slug)
  const schedules = useSchedules(slug)
  const students = useStudents(slug, { limit: 1 })
  const host = window.location.host
  const url = `${window.location.origin}/g/${slug}`
  const { copied, copy } = useCopyLink(url)

  const steps: Step[] = [
    {
      title: t('welcome.step1.title'),
      text: t('welcome.step1.text'),
      textMobile: t('welcome.step1.textMobile'),
      cta: t('welcome.step1.cta'),
      to: '/admin/$slug/actividades',
      done: (activities.data?.length ?? 0) > 0,
    },
    {
      title: t('welcome.step2.title'),
      text: t('welcome.step2.text'),
      textMobile: t('welcome.step2.textMobile'),
      cta: t('welcome.step2.cta'),
      to: '/admin/$slug/horarios',
      done: (schedules.data?.length ?? 0) > 0,
    },
    {
      title: t('welcome.step3.title'),
      text: t('welcome.step3.text'),
      textMobile: t('welcome.step3.textMobile'),
      cta: t('welcome.step3.cta'),
      to: '/admin/$slug/estudiantes',
      done: (students.data?.counts.all ?? 0) > 0,
    },
  ]
  const doneCount = steps.filter((s) => s.done).length
  const next = steps.findIndex((s) => !s.done)
  const nextStep = next === -1 ? undefined : steps[next]
  const mobileCta = next === 0 ? t('welcome.step1.ctaMobile') : nextStep?.cta

  return (
    <>
      <AdminPageHeader
        membership={membership}
        title={t('welcome.title')}
        description={t('welcome.text', { name: membership.gym.name })}
      />
      <p className="m-0 -mt-1.5 text-sm leading-[1.45] text-tx2 md:hidden">{t('welcome.textMobile')}</p>

      <div className="flex flex-wrap items-start gap-5">
        <section aria-label={t('welcome.title')} className="min-w-0 flex-[999_1_600px] overflow-hidden rounded-2xl border border-bd bg-sf">
          <div className="hidden items-center gap-3 border-b border-bd px-5 py-3.5 md:flex">
            <span className="text-[13px] font-semibold whitespace-nowrap text-tx2">{t('welcome.done', { n: doneCount })}</span>
            <span aria-hidden="true" className="h-1.5 max-w-[200px] flex-1 overflow-hidden rounded-[3px] bg-sf2">
              <span className="block h-1.5 rounded-[3px] bg-ac" style={{ width: `${Math.round((doneCount / 3) * 100)}%` }} />
            </span>
          </div>
          {steps.map((s, i) => {
            const isNext = i === next
            const badge = (
              <span
                aria-hidden="true"
                className={cx(
                  'flex shrink-0 items-center justify-center rounded-full font-bold',
                  'size-8 text-sm md:size-9 md:text-[15px]',
                  s.done ? 'bg-acs text-ac' : isNext ? 'bg-ac text-acfg' : 'bg-sf2 text-tx2',
                )}
              >
                {s.done ? '✓' : i + 1}
              </span>
            )
            return (
              <div key={s.to} className={cx(i > 0 && 'border-t border-bd')}>
                {/* Desktop row: text and a button. */}
                <div className="hidden flex-wrap items-center gap-4 px-5 py-[18px] md:flex">
                  {badge}
                  <div className="min-w-0 flex-[1_1_280px]">
                    <h2 className="m-0 text-[17px] font-semibold">{s.title}</h2>
                    <p className="m-0 mt-[3px] max-w-[520px] text-sm leading-[1.45] text-tx2">{s.text}</p>
                  </div>
                  <Link
                    to={s.to}
                    params={{ slug }}
                    className={cx(
                      'box-border flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold whitespace-nowrap no-underline',
                      isNext ? 'border border-ac bg-ac text-acfg hover:text-acfg' : 'border border-bd bg-sf text-tx hover:text-tx',
                    )}
                  >
                    <IconPlus size={18} strokeWidth={2.2} />
                    {s.cta}
                  </Link>
                </div>
                {/* Phone row: the whole row is the link. */}
                <Link to={s.to} params={{ slug }} className="flex items-center gap-3 py-3.5 pr-2.5 pl-3.5 text-tx no-underline hover:text-tx md:hidden">
                  {badge}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold">{s.title}</span>
                    <span className="mt-0.5 block text-[13px] leading-[1.4] text-tx3">{s.textMobile}</span>
                  </span>
                  <IconChevronRight size={18} className="shrink-0 text-tx3" />
                </Link>
              </div>
            )
          })}
          {isAdmin && (
            <div className="hidden items-center gap-2.5 border-t border-bd bg-bg px-5 py-3.5 text-[13px] leading-[1.45] text-tx2 md:flex">
              <IconShield />
              <span>
                {t('welcome.team.before')}
                <Link to="/admin/$slug/equipo" params={{ slug }} className="font-semibold">
                  {t('welcome.team.link')}
                </Link>
                {t('welcome.team.after')}
              </span>
            </div>
          )}
        </section>

        {nextStep && mobileCta && (
          <Link
            to={nextStep.to}
            params={{ slug }}
            className="-mt-2 flex h-[54px] w-full items-center justify-center gap-2 rounded-[14px] bg-ac text-base font-semibold text-acfg no-underline hover:text-acfg md:hidden"
          >
            <IconPlus size={18} strokeWidth={2.2} />
            {mobileCta}
          </Link>
        )}

        <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-5">
          <section aria-label={t('welcome.link.title')} className="md:rounded-2xl md:border md:border-bd md:bg-sf md:px-5 md:pt-[18px] md:pb-5">
            <h2 className="m-0 mb-2 text-[13px] font-semibold text-tx2 md:mb-3 md:text-lg md:text-tx">{t('welcome.link.title')}</h2>
            <div className="box-border flex h-12 items-center gap-2 rounded-[14px] border border-bd bg-sf pr-1 pl-3.5 md:h-11 md:rounded-xl md:bg-bg md:pl-3">
              <span className="min-w-0 flex-1 truncate text-[15px] text-tx2 md:text-[13px]">
                {host}/g/<span className="font-semibold text-tx">{slug}</span>
              </span>
              <button
                type="button"
                onClick={copy}
                className="flex h-10 items-center gap-1.5 rounded-[11px] border-0 bg-transparent px-3 text-sm font-semibold text-ac md:h-9 md:rounded-[9px] md:text-[13px]"
              >
                <span className="hidden md:inline-flex">
                  <IconCopy />
                </span>
                <span aria-live="polite">{copied ? t('welcome.link.copied') : t('welcome.link.copy')}</span>
              </button>
            </div>
            <p className="m-0 mx-1 mt-2 text-[13px] leading-[1.45] text-tx3 md:mx-0 md:mt-2.5">
              <span className="md:hidden">{t('welcome.link.noteMobile')}</span>
              <span className="hidden md:inline">{t('welcome.link.note')}</span>
            </p>
          </section>

          <section aria-label={t('welcome.free.title')} className="rounded-[14px] bg-acs px-3.5 py-3 md:rounded-2xl md:px-5 md:pt-[18px] md:pb-5">
            <h2 className="m-0 hidden text-base font-semibold md:block">{t('welcome.free.title')}</h2>
            {/* "Escuela" (the logo page) arrives with the paid logo; until then the word is plain text. */}
            <p className="m-0 hidden text-[13px] leading-normal text-tx2 md:mt-2 md:block">
              {t('welcome.free.before')}
              <span className="font-semibold text-ac">{t('welcome.free.link')}</span>
              {t('welcome.free.after')}
            </p>
            <p className="m-0 text-[13px] leading-[1.45] text-tx2 md:hidden">
              <span className="font-semibold text-tx">{t('welcome.freeMobile.lead')}</span>
              {t('welcome.freeMobile.text')}
            </p>
          </section>
        </div>
      </div>
    </>
  )
}
