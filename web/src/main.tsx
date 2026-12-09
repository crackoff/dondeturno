import '@fontsource-variable/inter'
import '@fontsource-variable/space-grotesk'
import './ui/theme.css'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createQueryClient } from './api/queryClient'
import { startPwa } from './app/pwa'
import { createAppRouter } from './app/router'

const queryClient = createQueryClient({
  // A request answered 401 (session expired or revoked): back to the login screen.
  onUnauthenticated: () => {
    if (!router.state.location.pathname.startsWith('/l/')) void router.navigate({ to: '/login', replace: true })
  },
})
const router = createAppRouter(queryClient)

const root = document.getElementById('root')
if (!root) throw new Error('#root missing in index.html')

startPwa()

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
