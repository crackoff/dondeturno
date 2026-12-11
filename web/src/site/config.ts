// Facts printed on the public page and in the legal texts. Change a value here and every page follows.
//
// SELLER and CONTACT_EMAIL are the owner's own legal details; they are never guessed.
// PENDING_OWNER lists what still waits for the owner's answer (a test keeps the list honest).

/** Public site. */
export const SITE_URL = 'https://dondeturno.app'

/** The only paid item: showing the school's own logo. USD per year, same list price in Uruguay and Argentina. */
export const LOGO_PRICE_USD = 79

/** SMS sent to one phone number in any 24 hours (internal/sms/outbox.go MaxPerPhonePerDay). */
export const SMS_PER_NUMBER_PER_DAY = 10

/** Days of advance notice before the service is closed down (Terms §8). */
export const SHUTDOWN_NOTICE_DAYS = 30

/** Days of advance notice before an important change of the Terms (Terms §10). */
export const TERMS_NOTICE_DAYS = 15

/**
 * Days after a charge in which the buyer can ask for a full refund of the logo subscription (Refund policy §2).
 * PROVISIONAL: Paddle rejects "no refunds" and wants 14 to 90 days; the owner has not chosen the wording yet.
 */
export const REFUND_DAYS = 30

/** Days to delete or anonymize data after a school or a person asks for it (Privacy §5). */
export const DELETION_DAYS = 30

/** Date of the current legal texts (ISO). */
export const LEGAL_UPDATED = '2026-12-10'

/** Who sells and operates the service, as printed in the Terms. Spanish and English forms of the same line. */
export const SELLER = {
  es: 'PENDIENTE: línea del vendedor',
  en: 'PENDING: seller line',
} as const

/** Public contact email (homepage footer, Terms, Privacy, Refunds). */
export const CONTACT_EMAIL = 'pendiente@example.invalid'

/** What still waits for the owner. Empty when everything is filled in. */
export const PENDING_OWNER: readonly string[] = ['seller line', 'contact email', 'refund wording']
