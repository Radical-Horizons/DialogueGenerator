import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.tsx'
// Ici et non avec le graphe, chargé plus tard : nos règles d'`index.css` doivent passer après les siennes.
import 'reactflow/dist/style.css'
import './fonts.css'
import './index.css'
import './interactions.css'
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



