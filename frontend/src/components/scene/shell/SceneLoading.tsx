/**
 * Chargement d'une scène (board `Etats` 05, stories 20.6 et 20.10) : la rangée « CHARGEMENT ·
 * n RÉPLIQUES », puis des filets d'un pixel, sans spinner. Partagé par le Script, la vue Graphe
 * et l'attente de la liste des scènes.
 */
import type { CSSProperties } from 'react'
import { redesignAccent, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { sceneLoadingLabel } from './sceneLoadingLabel'
import { monoText } from '../script/scriptModel'

const filetColumnStyle: CSSProperties = {
  maxWidth: 680,
  width: '100%',
  boxSizing: 'border-box',
  margin: '0 auto',
  padding: '34px 20px 0',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
}

export function SceneLoading({
  replyCount = null,
  testId = 'scene-loading',
}: {
  /** Répliques annoncées par le classeur ; inconnu : « CHARGEMENT » seul. */
  replyCount?: number | null
  testId?: string
}) {
  return (
    <div
      aria-busy="true"
      data-testid={testId}
      style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}
    >
      <div
        role="status"
        style={{
          height: 30,
          flex: 'none',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          padding: '0 40px',
          borderBottom: `1px solid ${redesignHairline.standard}`,
        }}
      >
        <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 99, background: redesignAccent.base }} />
        <span style={{ ...monoText(10, '0.08em'), color: redesignText.body }}>{sceneLoadingLabel(replyCount)}</span>
      </div>
      <div aria-hidden="true" style={filetColumnStyle}>
        {[100, 94, 60].map((width) => (
          <span key={width} style={{ height: 1, width: `${width}%`, background: redesignHairline.strong }} />
        ))}
      </div>
    </div>
  )
}
