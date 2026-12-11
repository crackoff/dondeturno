// Search params of /escuela (kept out of the lazy page so the route file stays small).

export interface SchoolSignInSearch {
  /** Google came back with an error (oauth, oauth_unverified, rate_limited). */
  error?: string
  /** "expired": an email link that expired or was used (from /l/$code). */
  link?: string
}

export function validateSchoolSignInSearch(search: Record<string, unknown>): SchoolSignInSearch {
  const out: SchoolSignInSearch = {}
  if (typeof search.error === 'string' && search.error.length < 40) out.error = search.error
  if (search.link === 'expired') out.link = 'expired'
  return out
}
