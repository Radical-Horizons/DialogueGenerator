/**
 * « Nouvelle version disponible · Recharger » : en bas au centre, au-dessus de la barre d'état,
 * pour ne couvrir aucune commande. Reste jusqu'au geste de l'auteur. Un texte payé qui ne vit que dans
 * la page serait perdu : il est dit d'abord, et l'auteur choisit.
 */
import { useEffect, useState } from 'react'
import { wouldLoseText } from '../../utils/lazyWithReload'
import { reloadAfterSave, watchForNewVersion } from '../../utils/newVersionNotice'
import { redesignAccent } from '../../theme/redesignTokens'
import { noticeBannerStyle, noticeButtonStyle } from './noticeBanner'

const RISK_CHECK_MS = 1000

export function NewVersionBanner() {
  const [state, setState] = useState<'none' | 'shown' | 'reloading' | 'risky'>('none')
  useEffect(() => watchForNewVersion(() => setState('shown')), [])
  // L'avertissement ne vaut plus une fois le texte posé ou refusé ; plusieurs stores en décident, d'où la relecture.
  useEffect(() => {
    if (state !== 'risky') return
    const timer = window.setInterval(() => {
      if (!wouldLoseText()) setState('shown')
    }, RISK_CHECK_MS)
    return () => window.clearInterval(timer)
  }, [state])
  if (state === 'none') return null
  const reloading = state === 'reloading'
  const reload = () => {
    const warned = state === 'risky'
    setState('reloading')
    void reloadAfterSave(() => (!warned && wouldLoseText() ? setState('risky') : window.location.reload()))
  }
  return (
    <div role="status" style={noticeBannerStyle}>
      <span>{state === 'risky' ? 'Recharger perdrait un texte en cours' : 'Nouvelle version disponible'}</span>
      <button
        type="button"
        disabled={reloading}
        style={{ ...noticeButtonStyle, color: redesignAccent.text, fontWeight: 500 }}
        onClick={reload}
      >
        {reloading ? 'Enregistrement…' : state === 'risky' ? 'Recharger quand même' : 'Recharger'}
      </button>
      <button type="button" aria-label="Plus tard" style={noticeButtonStyle} onClick={() => setState('none')}>
        ×
      </button>
    </div>
  )
}
