import type { ButtonHTMLAttributes, CSSProperties, ReactElement, ReactNode } from 'react'
import { cx } from '@/lib/cx'
import { CountBadge } from './Badge'

// ───────────── Mobile: floating glass bottom nav (student app, admin on phones) ─────────────

export interface GlassNavProps {
  label: string
  children: ReactNode
  /** Number of items (grid columns). */
  columns?: number
  className?: string
}

export function GlassNav({ label, children, columns = 3, className }: GlassNavProps): ReactElement {
  const style: CSSProperties = { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }
  return (
    <nav
      aria-label={label}
      style={style}
      className={cx(
        'glass fixed right-6 bottom-[max(22px,env(safe-area-inset-bottom))] left-6 z-20 mx-auto grid max-w-[342px] gap-1 rounded-[32px] p-1.5',
        'shadow-[0_12px_32px_rgba(0,0,0,0.16),0_2px_6px_rgba(0,0,0,0.06)]',
        className,
      )}
    >
      {children}
    </nav>
  )
}

/**
 * Classes of a nav item. Active state comes from `data-status="active"`, which TanStack Router's `<Link>`
 * sets by itself; buttons pass it explicitly. Use it on `<Link className={glassNavItemClass}>`.
 */
export const glassNavItemClass =
  'flex h-[54px] flex-col items-center justify-center gap-[3px] rounded-[26px] border-0 bg-transparent text-[11px] font-medium text-tx2 data-[status=active]:bg-glassac data-[status=active]:font-semibold data-[status=active]:text-ac'

/** Icon + label (+ optional red count) inside a nav item. */
export function GlassNavItemContent({ icon, label, count }: { icon: ReactNode; label: ReactNode; count?: number }): ReactElement {
  return (
    <>
      <span className="relative flex">
        {icon}
        {count !== undefined && <CountBadge count={count} />}
      </span>
      {label}
    </>
  )
}

export interface GlassNavButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active: boolean
  icon: ReactNode
  label: ReactNode
  count?: number
}

/** Nav item that is a button (student views, "Cuenta" menu). */
export function GlassNavButton({ active, icon, label, count, className, type = 'button', ...rest }: GlassNavButtonProps): ReactElement {
  return (
    <button type={type} data-status={active ? 'active' : undefined} className={cx(glassNavItemClass, className)} {...rest}>
      <GlassNavItemContent icon={icon} label={label} count={count} />
    </button>
  )
}

// ───────────── Page scroller for layouts with a glass nav ─────────────

/** Selector of the page scroller, for the router's scroll-to-top on navigation. */
export const pageScrollerSelector = '[data-page-scroller]'

/**
 * Full-screen scroll area for layouts with a fixed glass nav (student app, admin on phones). The page
 * scrolls here instead of the document, so mobile browsers never collapse their toolbars. On a page only a
 * little taller than the screen, Chrome on iOS hid and re-showed its bottom bar on every scroll, and the
 * fixed nav jumped with it. `phonesOnly` keeps document scrolling from `md` up.
 */
export function PageScroller({ phonesOnly = false, className, children }: { phonesOnly?: boolean; className?: string; children: ReactNode }): ReactElement {
  return (
    <div
      data-page-scroller=""
      data-scroll-restoration-id="page"
      className={cx(phonesOnly ? 'max-md:fixed max-md:inset-0 max-md:overflow-y-auto' : 'fixed inset-0 overflow-y-auto', className)}
    >
      {children}
    </div>
  )
}

// ───────────── Desktop: sidebar layout (admin, platform) ─────────────

export interface AppShellProps {
  /** Top of the sidebar: gym switcher (admin) or brand (platform). */
  sidebarHeader: ReactNode
  /** Sidebar links (use `sidebarItemClass`). */
  sidebarNav: ReactNode
  navLabel: string
  /** Bottom of the sidebar: person + logout. */
  sidebarFooter?: ReactNode
  /** Glass bottom nav for phones; when given, the sidebar shows from `md` up only. */
  mobileNav?: ReactNode
  children: ReactNode
}

/**
 * Admin and platform layout: 232px sidebar + main column (padding 28/32/40, 20px gaps).
 * With `mobileNav`, phones get the admin-mobile layout instead (no sidebar, glass nav at the bottom).
 */
export function AppShell({ sidebarHeader, sidebarNav, navLabel, sidebarFooter, mobileNav, children }: AppShellProps): ReactElement {
  const content = (
    <>
      <aside
        className={cx(
          'box-border shrink-0 flex-col gap-6 border-bd bg-sf px-3.5 py-5',
          'md:sticky md:top-0 md:h-dvh md:w-[232px] md:border-r',
          mobileNav ? 'hidden md:flex' : 'flex border-b md:border-b-0',
        )}
      >
        {sidebarHeader}
        <nav aria-label={navLabel} className="flex flex-col gap-0.5">
          {sidebarNav}
        </nav>
        <div className="hidden flex-1 md:block" />
        {sidebarFooter}
      </aside>
      <main
        className={cx(
          'box-border flex min-w-0 flex-1 flex-col gap-5 md:px-8 md:pt-7 md:pb-10',
          mobileNav ? 'px-5 pt-5 pb-[116px]' : 'px-5 pt-6 pb-10',
        )}
      >
        {children}
      </main>
    </>
  )
  if (!mobileNav) return <div className="flex min-h-dvh flex-col md:flex-row">{content}</div>
  return (
    <PageScroller phonesOnly className="md:flex md:min-h-dvh">
      {content}
      <div className="md:hidden">{mobileNav}</div>
    </PageScroller>
  )
}

/** Sidebar link classes; active state from TanStack's `data-status="active"`. */
export const sidebarItemClass =
  'flex h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-tx2 [&:not([data-status=active]):hover]:bg-sf2 data-[status=active]:bg-acs data-[status=active]:font-semibold data-[status=active]:text-ac'

/** Person row at the bottom of the sidebar. */
export function SidebarPerson({ avatar, name, sub, action }: { avatar: ReactNode; name: string; sub?: string; action?: ReactNode }): ReactElement {
  return (
    <div className="flex items-center gap-2.5 border-t border-bd px-1 pt-2">
      {avatar}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{name}</span>
        {sub && <span className="block truncate text-xs text-tx3 tabular-nums">{sub}</span>}
      </span>
      {action}
    </div>
  )
}

export interface PageHeaderProps {
  title: ReactNode
  /** Desktop only: intro text under the title. */
  description?: ReactNode
  /** Phones only: small line above the title ("Náutico Ribera · Admin"). */
  eyebrow?: ReactNode
  /** Desktop actions (full buttons). */
  actions?: ReactNode
  /** Phone action (usually a 44px "+" icon button). */
  mobileAction?: ReactNode
}

/** Page title block: 30px title + intro on desktop, eyebrow + 26px title on phones. */
export function PageHeader({ title, description, eyebrow, actions, mobileAction }: PageHeaderProps): ReactElement {
  return (
    <div className="flex flex-wrap items-center gap-3 md:items-end md:gap-4">
      <div className="min-w-0 flex-1 md:basis-[360px]">
        {eyebrow && <div className="text-[13px] font-medium text-tx3 md:hidden">{eyebrow}</div>}
        <h1 className="m-0 text-[26px] leading-[1.15] font-bold md:text-[30px]">{title}</h1>
        {description && <p className="m-0 mt-1.5 hidden max-w-[680px] text-sm leading-normal text-tx2 md:block">{description}</p>}
      </div>
      {actions && <div className="hidden items-center gap-2.5 md:flex">{actions}</div>}
      {mobileAction && <div className="md:hidden">{mobileAction}</div>}
    </div>
  )
}
