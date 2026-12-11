// Types generated from api/openapi.yaml (`npm run gen:api` → schema.d.ts, also run before typecheck and build).
// Import API shapes from here: `import type { Me, Schemas } from '@/api/types'`.
import type { components } from './schema'

export type Schemas = components['schemas']

export type Me = Schemas['Me']
export type MeUser = Schemas['MeUser']
export type Membership = Schemas['Membership']
export type Gym = Schemas['Gym']
export type Role = Schemas['Role']
export type Country = Schemas['Country']
export type ApiLocale = Schemas['Locale']
export type RequestLinkRequest = Schemas['RequestLinkRequest']
export type RedeemRequest = Schemas['RedeemRequest']
export type UpdateMeRequest = Schemas['UpdateMeRequest']
export type ApiErrorBody = Schemas['Error']
export type AuthOptions = Schemas['AuthOptions']
export type EmailLinkRequest = Schemas['EmailLinkRequest']
export type SignupCountry = Schemas['SignupCountry']
export type SlugCheck = Schemas['SlugCheck']
export type SchoolSignup = Schemas['SchoolSignup']
