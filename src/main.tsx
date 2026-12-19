import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './app/App.tsx'
import { installErrorReporting } from './lib/report-error'
import { installKeepCaretVisible } from './lib/keep-caret-visible'

installErrorReporting()
installKeepCaretVisible()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
