import { useId, type ReactElement } from 'react'

const TICKET =
  'M260 312H764a48 48 0 0 1 48 48V460a52 52 0 0 0 0 104V664a48 48 0 0 1-48 48H260a48 48 0 0 1-48-48V564a52 52 0 0 0 0-104V360a48 48 0 0 1 48-48z'

export interface AppIconProps {
  size?: number
  /** Accessible name; omit for a decorative icon. */
  label?: string
  /** Soft teal drop shadow, as on the sign-in screen. */
  shadow?: boolean
  className?: string
}

/** DondeTurno app icon: a ticket with a stopwatch on the teal gradient (same art as brand/icon.svg). */
export function AppIcon({ size = 36, label, shadow = false, className }: AppIconProps): ReactElement {
  const gradientId = `dt-icon-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      style={{ display: 'block', flexShrink: 0, filter: shadow ? 'drop-shadow(0 6px 14px rgba(10,110,105,0.28))' : undefined }}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#16A79E" />
          <stop offset="1" stopColor="#075A55" />
        </linearGradient>
      </defs>
      <rect width="1024" height="1024" rx="230" fill={`url(#${gradientId})`} />
      <g transform="rotate(-12 512 512) translate(512 512) scale(1.25) translate(-512 -512)">
        <path transform="translate(0 22)" d={TICKET} fill="#02312E" opacity="0.28" />
        <path d={TICKET} fill="#F5FBFA" />
        <path d="M404 344V680" stroke="#A8D5D0" strokeWidth="12" strokeLinecap="round" strokeDasharray="4 30" />
        <circle cx="308" cy="512" r="34" fill="#0A6E69" />
        <g transform="translate(606 512) scale(0.9) translate(-606 -512)">
          <rect x="578" y="360" width="56" height="34" rx="10" fill="#0A6E69" />
          <rect x="594" y="388" width="24" height="30" fill="#0A6E69" />
          <rect x="688" y="398" width="30" height="44" rx="10" fill="#0A6E69" transform="rotate(45 703 420)" />
          <circle cx="606" cy="540" r="118" fill="none" stroke="#0A6E69" strokeWidth="36" />
          <path d="M606 540L660 486" stroke="#0A6E69" strokeWidth="30" strokeLinecap="round" />
          <circle cx="606" cy="540" r="20" fill="#0A6E69" />
        </g>
      </g>
    </svg>
  )
}

/** "Funciona con [icon] DondeTurno" footer of the sign-in screens. */
export function PoweredBy({ label }: { label: string }): ReactElement {
  return (
    <div className="flex items-center justify-center gap-1.5 text-xs text-tx3">
      {label} <AppIcon size={16} />
      <span className="font-semibold text-tx2">DondeTurno</span>
    </div>
  )
}
