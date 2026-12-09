// Color picker of the design (AdminActivities "Color"): 5 × 2 swatches, selected one with a ring and a check.
import type { ReactElement } from 'react'
import { IconCheck } from './icons'

export const PALETTE = [
  { key: 'red', color: '#E5484D' },
  { key: 'orange', color: '#F76B15' },
  { key: 'amber', color: '#D9A100' },
  { key: 'green', color: '#46A758' },
  { key: 'teal', color: '#12A594' },
  { key: 'sky', color: '#0797D6' },
  { key: 'blue', color: '#3E63DD' },
  { key: 'violet', color: '#6E56CF' },
  { key: 'pink', color: '#D6409F' },
  { key: 'gray', color: '#7C8591' },
] as const

export type PaletteKey = (typeof PALETTE)[number]['key']

export interface ColorSwatchesProps {
  value: string
  onChange: (color: string) => void
  /** Accessible name of each swatch ("Rojo" / "Red"). */
  labelOf: (key: PaletteKey) => string
  /** Name for a current color that is not in the palette. */
  customLabel: string
  legend: string
  legendClassName?: string
}

export function ColorSwatches({ value, onChange, labelOf, customLabel, legend, legendClassName = 'lbl' }: ColorSwatchesProps): ReactElement {
  const current = value.toUpperCase()
  const inPalette = PALETTE.some((p) => p.color === current)
  const items: { label: string; color: string }[] = PALETTE.map((p) => ({ label: labelOf(p.key), color: p.color }))
  if (!inPalette && /^#[0-9A-F]{6}$/.test(current)) items.push({ label: customLabel, color: current })
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className={legendClassName} style={{ padding: 0 }}>
        {legend}
      </legend>
      <div className="grid grid-cols-5 gap-2">
        {items.map((p) => {
          const on = p.color === current
          return (
            <button
              key={p.color}
              type="button"
              aria-label={p.label}
              aria-pressed={on}
              onClick={() => onChange(p.color)}
              className="flex h-11 items-center justify-center rounded-xl border-0 text-white"
              style={{ background: p.color, boxShadow: on ? `0 0 0 2px var(--sf), 0 0 0 4px ${p.color}` : 'none' }}
            >
              {on && <IconCheck size={18} strokeWidth={2.6} />}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
