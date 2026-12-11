// Public pages: the home gate (`/`), pricing, the school placeholder and the legal texts.
// Owner: the public-site work. Everything here is reachable without signing in.
//
//   /                       student calendar when signed in, public page when not
//   /precios                pricing on its own page (the URL given to Paddle)
//   /escuela                "opens soon" for school sign-in / registration (not built yet)
//   /terminos /privacidad /reembolsos           legal texts, Spanish (controls)
//   /en/terms /en/privacy /en/refunds           legal texts, English (translation)
import { createRoute, lazyRouteComponent } from '@tanstack/react-router'
import { rootRoute } from '@/app/root'
import { redirectHomeToPanel } from '@/lib/guards'
import { HomePage } from './HomePage'

const publicPages = () => import('./PublicPage')
const legalPages = () => import('./legal/pages')
const schoolPage = () => import('./SchoolSoonPage')

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: ({ context }) => redirectHomeToPanel(context.queryClient),
  component: HomePage,
})

const pricingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'precios',
  component: lazyRouteComponent(publicPages, 'PricingPage'),
})

const schoolRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'escuela',
  component: lazyRouteComponent(schoolPage, 'SchoolSoonPage'),
})

const termsEsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'terminos',
  component: lazyRouteComponent(legalPages, 'TermsEs'),
})
const privacyEsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'privacidad',
  component: lazyRouteComponent(legalPages, 'PrivacyEs'),
})
const refundsEsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'reembolsos',
  component: lazyRouteComponent(legalPages, 'RefundsEs'),
})
const termsEnRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'en/terms',
  component: lazyRouteComponent(legalPages, 'TermsEn'),
})
const privacyEnRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'en/privacy',
  component: lazyRouteComponent(legalPages, 'PrivacyEn'),
})
const refundsEnRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: 'en/refunds',
  component: lazyRouteComponent(legalPages, 'RefundsEn'),
})

export const siteRoutes = [
  homeRoute,
  pricingRoute,
  schoolRoute,
  termsEsRoute,
  privacyEsRoute,
  refundsEsRoute,
  termsEnRoute,
  privacyEnRoute,
  refundsEnRoute,
]
