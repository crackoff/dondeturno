// Route components of the legal pages: one per document and language (see ../routes.tsx).
import type { ReactElement } from 'react'
import { LegalPage } from './LegalPage'

export function TermsEs(): ReactElement {
  return <LegalPage doc="terms" lang="es" />
}
export function PrivacyEs(): ReactElement {
  return <LegalPage doc="privacy" lang="es" />
}
export function RefundsEs(): ReactElement {
  return <LegalPage doc="refunds" lang="es" />
}
export function TermsEn(): ReactElement {
  return <LegalPage doc="terms" lang="en" />
}
export function PrivacyEn(): ReactElement {
  return <LegalPage doc="privacy" lang="en" />
}
export function RefundsEn(): ReactElement {
  return <LegalPage doc="refunds" lang="en" />
}
