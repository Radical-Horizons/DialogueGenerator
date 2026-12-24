import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
import './fonts.css'
import './index.css'
import { publishTokens } from './theme/publishTokens'
import { applyInitialAppearance } from './store/appearanceStore'
import { forgetRetiredPreferences } from './utils/retiredPreferences'

publishTokens()
// Apparence de la copie locale avant le premier rendu : pas de flash Nuit → Papier.
applyInitialAppearance()
forgetRetiredPreferences()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)



