# DondeTurno web (SPA)

React + TypeScript (strict) + Vite, TanStack Router + TanStack Query, Tailwind v4 on the design tokens, PWA.
The build goes to `../internal/web/dist` and is embedded in the Go binary (same origin as `/api/v1`).

Approved design: `../design/*.dc.html`. Spec: `../docs/ARCHITECTURE.md` (§3 URLs, §5 auth, §10 frontend).

## Build and run

Builds run on **GitHub Actions** (`.github/workflows/web.yml`): install → `gen:api` → typecheck → lint → test → build,
then the SPA is uploaded as the `web-dist` artifact. Nothing is installed globally; dependencies live in `web/node_modules`.

| Script | What |
|---|---|
| `npm run dev` | Vite on http://localhost:5173, `/api` proxied to the Go server on `http://localhost:8080` |
| `npm run dev:mock` | Same, but `/api/v1` answered by an in-memory mock (`mock/devApi.ts`), no backend needed |
| `npm run gen:api` | `api/openapi.yaml` → `src/api/schema.d.ts` (git-ignored; runs automatically before `typecheck` and `build`) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint (typescript-eslint, react-hooks, react-refresh) |
| `npm test` | Vitest + Testing Library (jsdom) |
| `npm run build` | Typecheck + production build into `../internal/web/dist` (emptied first) |

Mock logins (`dev:mock`): any country, number ending in `123456` (student in 2 gyms + admin), `000001` (platform owner +
teacher of a suspended gym), `55550142` (student). The SMS link is printed in the Vite terminal (`/l/K7Q2X9PM`, …).
Other numbers → "No encontramos este teléfono". Codes `EXPIRED1` / `USED0001` show the expired / used link screens.

Dev with the real backend: the Go server must accept the Vite origin `http://localhost:5173` (Origin check) and SMS links
should point to it (`DT_PUBLIC_URL=http://localhost:5173`).

## Folders and owners

Phase-2 sessions work in parallel, each in its own folders. Shared folders change only by agreement.

| Path | Owner | What |
|---|---|---|
| `src/site/**` | public-site session | Public page (`/`, `/precios`), legal texts (`/terminos`, `/en/terms`…). Facts in `src/site/config.ts` |
| `src/student/**` | student session | Student app (`/`, `/g/$gymSlug`) |
| `src/admin/**` | admin + platform session | Admin panel (`/admin/$slug/*`), lazy chunk |
| `src/platform/**` | admin + platform session | Platform owner (`/platform/*`), lazy chunk |
| `src/school/**` | school signup | School staff sign-in (`/escuela`: Google or email link) and registration (`/escuela/nueva`), lazy chunk; "Primeros pasos" lives in `src/admin/welcome` |
| `src/i18n/school.es.ts` | school signup | School sign-in, registration and first-steps texts (Spanish only) |
| `src/i18n/student.es.ts`, `student.en.ts` | student session | Student texts |
| `src/i18n/site.es.ts`, `legal.es.ts`, `legal.en.ts` | public-site session | Public page and legal-layout texts (the legal documents are in `src/site/legal/`) |
| `src/i18n/admin.es.ts` | admin + platform session | Admin texts (Spanish only) |
| `src/i18n/platform.en.ts` | admin + platform session | Platform texts (English only) |
| `src/auth/**` | foundation | `/login`, "Revisá tus SMS", `/l/$code` |
| `src/app/**` | foundation | Root/authed routes, route tree, shared screens (not found, error, gym suspended) |
| `src/api/**` | shared | Fetch wrapper, Query client, `useMe`, auth calls, generated types |
| `src/ui/**` | shared | UI kit from the design |
| `src/lib/**` | shared | Guards, session helpers, phone countries, utils |
| `src/i18n/*` (other files) | shared | `t()`, locale, Intl formatting, common texts |
| `mock/devApi.ts` | shared | Dev mock; add endpoints you need |

## Routes: how an area adds pages

The tree is assembled in `src/app/router.tsx` from one array per area. **Add pages only in your area's `routes.tsx`**:

```tsx
// src/admin/routes.tsx
const rosterRoute = createRoute({
  getParentRoute: () => adminRoute,
  path: 'horarios/$sessionId',
  component: lazyRouteComponent(pages, 'RosterPage'), // export RosterPage from ./pages (or another lazy module)
})
export const adminRoutes = [adminRoute.addChildren([indexRoute, scheduleRoute, /* … */ rosterRoute])]
```

- Student routes are children of `authedRoute` (signed in; `context.me`). Admin/platform components must be loaded with
  `lazyRouteComponent(() => import('./…'))` so students never download them. Never import `src/admin/**` or
  `src/platform/**` from shared or student code.
- **Type rule** (TanStack Router): give every route component and every function used in `beforeLoad` an explicit return
  type (`(): ReactElement`, `(me: Me): void`). Without it the route types can depend on themselves and `tsc` fails.
- Guards live in `src/lib/guards.ts`: `requireMe` (on `authedRoute`), `requireStaff(me, slug)` (admin or teacher of the
  gym; suspended gyms pass, the layout shows `<GymSuspended>`), `requirePlatformOwner(me)`. Teachers get the admin
  panel; hide hold/staff controls with `membership.role === 'admin'`.
- Inside components: `useAuthedMe()` (signed-in user), `useParams({ strict: false })`, `<Link to="/admin/$slug/horarios" params={{ slug }}>`.
  Links get `data-status="active"`; `sidebarItemClass` / `glassNavItemClass` style it.

## Texts (i18n)

- Student app: Spanish (Rioplatense) by default, English from the Cuenta menu. Admin: Spanish only. Platform: English only.
- Catalogs are flat objects. The Spanish file is the source; the English one is typed `MessagesLike<typeof es>`,
  so a missing key fails the typecheck. Values are strings or functions of one params object:

```ts
// student.es.ts
'class.spotsLeft': ({ n }: { n: number }) => (n === 1 ? 'queda 1 lugar' : `quedan ${n} lugares`),
```

```tsx
const t = useStudentT()          // student (follows the UI language)
t('class.spotsLeft', { n: 3 })
import { adminT as t } from '@/i18n/admin'        // admin, static
import { platformT as t } from '@/i18n/platform'  // platform, static
const c = useCommonT()           // shared texts; useCommonT('es') in admin, useCommonT('en') in platform
```

- Language: `useLocale()`; change it with `useChangeLocale().mutate('en')` (localStorage at once + `PATCH /me` when
  signed in). After sign-in the server's `Me.user.locale` wins. Set `<html lang>` with `useDocumentLang(lang)`.
- Dates and times: `src/i18n/format.ts` (Intl, `es-UY` / `en`), always passing the gym's timezone:
  `formatTime(starts_at, gym.timezone, locale)` → `08:00`, `formatAgendaDay(d, now, tz, locale)` → `Hoy · mar 8 dic`,
  `formatDuration(90)` → `1 h 30 min`, `dayKey(d, tz)` for grouping by day.

## API calls

- Types come from the OpenAPI spec: `import type { Me, Schemas } from '@/api/types'` (`Schemas['Calendar']`, …).
- Calls go through `api.get/post/put/patch/del` (`src/api/client.ts`): same-origin cookies, JSON, JSON content type on
  every mutation (CSRF rule), `FormData` passes through for `PUT /me/photo`. Errors are `ApiError { status, code, details }`.
- Show errors with `apiErrorText(err, locale, areaMessages?)` / `useApiErrorText(areaMessages?, fixedLocale?)`: it uses
  `error.<code>` from your catalog, then the shared one (`src/i18n/common.es.ts`), then a generic text. Add your area's
  codes to your catalog, e.g. `'error.capacity_below_bookings': '…'`.
- Put each area's queries/mutations in its own folder (e.g. `src/student/api.ts`) with TanStack Query. A 401 anywhere
  clears the session and goes to `/login`. Booking/cancel must update the cache optimistically and roll back on error.
- `toast(message, { tone })` for short feedback.

## UI kit (`src/ui`)

Tokens are CSS variables (`src/ui/theme.css`, light + dark from `prefers-color-scheme`) mapped to Tailwind colors:
`bg-bg bg-sf bg-sf2 text-tx text-tx2 text-tx3 border-bd bg-ac text-acfg bg-acs bg-wbg text-wtx border-wbd bg-dbg text-dng
bg-glassac bg-scrim bg-badge`, plus `.glass`, `.glass-menu`, `.fld`, `.lbl`. Fonts: Inter (body), Space Grotesk (h1/h2,
`font-display`), self-hosted.

| Component | Use |
|---|---|
| `Button` (`primary/secondary/outline/ghost/danger/danger-ghost`, `sm/md/lg/custom`), `IconButton` | Actions |
| `Input`, `Select` (`dotColor`), `SearchInput`, `CheckboxRow`, `Label`, `FieldHint`, `PhoneInput` (`lg` sign-in / `md` forms) | Forms |
| `Card`, `Panel`, `GlassCard` | Surfaces |
| `Dialog` (`dialog` / `sheet`), `Menu` + `MenuItem` / `MenuRadioItem` / `MenuLabel` / `MenuSeparator`, `Overlay` | Overlays |
| `Avatar`, `GymTile`, `StatusPill`, `Tag`, `CountTag`, `CountBadge`, `ColorDot`, `Chip`, `Segmented`, `Switch` | Data |
| `toast`, `Alert`, `EmptyState`, `MessageScreen`, `Spinner` | Feedback |
| `AppShell` + `sidebarItemClass` + `SidebarPerson`, `PageHeader`, `GlassNav` + `GlassNavButton` / `glassNavItemClass` | Layout |
| `AppIcon`, `PoweredBy`, icons (`IconCalendar`, …) | Brand, icons |

## PWA

`vite-plugin-pwa` (manifest from §10 "Brand assets", icons in `public/`), service worker precaches the app shell
(JS, CSS, HTML, Latin fonts); API calls always go to the network. The Go server should send `Cache-Control: no-cache`
for `/index.html`, `/sw.js`, `/registerSW.js`, `/manifest.webmanifest`, long cache for `/assets/*`, and fall back to
`index.html` for any non-API path.
