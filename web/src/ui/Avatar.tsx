import type { ReactElement } from 'react'
import { cx } from '@/lib/cx'
import { initials } from '@/lib/initials'
import { IconSail } from './icons'

export type AvatarTone = 'neutral' | 'accent' | 'warn'

const tones: Record<AvatarTone, string> = {
  neutral: 'bg-sf2 text-tx2',
  accent: 'bg-acs text-ac',
  warn: 'bg-wbg text-wtx',
}

export interface AvatarProps {
  name: string
  photoUrl?: string | null
  /** 24 (nav), 28/30 (rosters), 36/38 (lists), 44 (account menu). */
  size?: number
  tone?: AvatarTone
  className?: string
}

/** Round person avatar: photo or initials. */
export function Avatar({ name, photoUrl, size = 36, tone = 'neutral', className }: AvatarProps): ReactElement {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.36) }
  if (photoUrl) {
    return <img src={photoUrl} alt="" width={size} height={size} className={cx('shrink-0 rounded-full object-cover', className)} style={style} />
  }
  return (
    <span
      aria-hidden="true"
      className={cx('flex shrink-0 items-center justify-center rounded-full font-semibold tracking-[0.02em]', tones[tone], className)}
      style={style}
    >
      {initials(name)}
    </span>
  )
}

export interface GymTileProps {
  name: string
  color: string
  logoUrl?: string | null
  /** 36 (headers), 32 (menu rows). */
  size?: number
  /** Shows the sail mark instead of initials (gym without logo, as in the design's home gym). */
  mark?: boolean
  className?: string
}

/** Rounded-square gym tile in the gym's color with white initials (or its logo). */
export function GymTile({ name, color, logoUrl, size = 36, mark = false, className }: GymTileProps): ReactElement {
  const style = { width: size, height: size, borderRadius: Math.round(size * 0.3), background: color, fontSize: Math.round(size * 0.37) }
  if (logoUrl) {
    return <img src={logoUrl} alt="" className={cx('shrink-0 object-cover', className)} style={style} />
  }
  return (
    <span aria-hidden="true" className={cx('flex shrink-0 items-center justify-center font-bold text-white', className)} style={style}>
      {mark ? <IconSail size={Math.round(size * 0.56)} /> : initials(name, 'place')}
    </span>
  )
}
