import { forwardRef } from 'react'
import type { Locale } from '@/i18n/core'
import { cx } from '@/lib/cx'
import { COUNTRIES, countryInfo, isCountryCode, type CountryCode } from '@/lib/phone'
import { IconChevronDown } from './icons'

export interface PhoneInputProps {
  id: string
  country: CountryCode
  onCountryChange: (country: CountryCode) => void
  value: string
  onValueChange: (value: string) => void
  /** Accessible name of the country dropdown ("País" / "Country"). */
  countryLabel: string
  /** Language of the country names in the dropdown. */
  locale: Locale
  invalid?: boolean
  describedBy?: string
  /** lg: sign-in screen (54px, flag + code inside the field). md: admin/platform forms (`.fld` select + input). */
  size?: 'lg' | 'md'
  autoFocus?: boolean
  disabled?: boolean
  name?: string
}

/**
 * Phone number with a country dropdown: 🇺🇾 +598 (default) / 🇦🇷 +54 / 🇧🇷 +55.
 * The number is sent as typed together with the country; the server parses and validates it.
 */
export const PhoneInput = forwardRef<HTMLInputElement, PhoneInputProps>(function PhoneInput(
  { id, country, onCountryChange, value, onValueChange, countryLabel, locale, invalid, describedBy, size = 'lg', autoFocus, disabled, name },
  ref,
) {
  const cc = countryInfo(country)
  const onSelect = (v: string): void => {
    if (isCountryCode(v)) onCountryChange(v)
  }

  if (size === 'md') {
    return (
      <div className="flex gap-2">
        <div className="relative shrink-0 basis-[116px]">
          <label htmlFor={`${id}-cc`} className="sr-only">
            {countryLabel}
          </label>
          <select
            id={`${id}-cc`}
            className="fld pr-[30px]"
            value={country}
            disabled={disabled}
            onChange={(e) => onSelect(e.target.value)}
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {c.dial}
              </option>
            ))}
          </select>
          <IconChevronDown size={16} className="pointer-events-none absolute top-3.5 right-2.5 text-tx3" />
        </div>
        <input
          ref={ref}
          id={id}
          name={name}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          className="fld min-w-0 flex-1 tabular-nums"
          placeholder={cc.placeholder}
          value={value}
          disabled={disabled}
          autoFocus={autoFocus}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => onValueChange(e.target.value)}
        />
      </div>
    )
  }

  return (
    <div
      className={cx(
        'box-border flex h-[54px] items-center overflow-hidden rounded-[14px] bg-sf',
        invalid ? 'border-[1.5px] border-dng' : 'border border-bd focus-within:border-ac',
      )}
    >
      <div className="relative h-full shrink-0 border-r border-bd focus-within:bg-sf2">
        <span
          aria-hidden="true"
          className="flex h-full items-center gap-1.5 pr-2.5 pl-3.5 text-base font-medium text-tx tabular-nums"
        >
          <span className="text-xl leading-none">{cc.flag}</span>
          {cc.dial}
          <IconChevronDown size={14} strokeWidth={2.2} className="text-tx3" />
        </span>
        <select
          aria-label={countryLabel}
          value={country}
          disabled={disabled}
          onChange={(e) => onSelect(e.target.value)}
          className="absolute inset-0 h-full w-full border-0 text-base opacity-0"
        >
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.flag} {c.name[locale]} ({c.dial})
            </option>
          ))}
        </select>
      </div>
      <input
        ref={ref}
        id={id}
        name={name}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder={cc.placeholder}
        value={value}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-invalid={invalid ? 'true' : 'false'}
        aria-describedby={describedBy}
        onChange={(e) => onValueChange(e.target.value)}
        className="h-full min-w-0 flex-1 border-0 bg-transparent px-3.5 text-[17px] text-tx tabular-nums outline-none focus-visible:outline-none"
      />
    </div>
  )
})

