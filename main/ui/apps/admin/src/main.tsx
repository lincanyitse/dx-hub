import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import App from '@/App.tsx'

import '@/styles/admin.css'
import '@/styles/base.css'
// base.css carries the reset; the Tailwind reset from UnoCSS would strip
// button backgrounds and win on specificity, so it is not imported.
import '@/styles/tokens.css'
import 'virtual:uno.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
