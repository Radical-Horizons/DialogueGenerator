/**
 * Bascule de lentille de la vue Graphe d'une scène (story 20.7, lot B ; board `Graphe`) :
 * TEXTE · TECHNIQUE, puis « TOUCHE L ». Posée et inactive : TEXTE reste enfoncé ; TECHNIQUE et
 * la touche L arrivent avec la story 20.9.
 */
import type { CSSProperties } from 'react'
import { redesignControl, redesignFont, redesignSurface, redesignText } from '../../theme/redesignTokens'

export const TECHNICAL_LENS_PENDING_REASON = 'Lentille Technique : story 20.9'

const lensButtonStyle: CSSProperties = {
  height: 26,
  padding: '0 11px',
  border: 'none',
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.08em',
}

export function SceneLensToggle() {
  return (
    <>
      <span aria-hidden="true" style={{ flex: 1, minWidth: 0 }} />
      <div
        role="group"
        aria-label="Lentille"
        data-testid="scene-lens-toggle"
        style={{ display: 'flex', alignItems: 'center', gap: 9, flex: 'none' }}
      >
        <div
          style={{
            display: 'flex',
            border: `1px solid ${redesignControl.border}`,
            borderRadius: 6,
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            aria-pressed="true"
            style={{
              ...lensButtonStyle,
              background: redesignSurface.nodeHeader,
              color: redesignText.strong,
              cursor: 'default',
            }}
          >
            TEXTE
          </button>
          <button
            type="button"
            aria-pressed="false"
            aria-disabled="true"
            title={TECHNICAL_LENS_PENDING_REASON}
            style={{
              ...lensButtonStyle,
              borderLeft: `1px solid ${redesignControl.border}`,
              background: 'transparent',
              color: redesignText.label,
              opacity: 0.55,
              cursor: 'not-allowed',
            }}
          >
            TECHNIQUE
          </button>
        </div>
        <span
          title={TECHNICAL_LENS_PENDING_REASON}
          style={{
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.05em',
            color: redesignText.label,
            opacity: 0.55,
            whiteSpace: 'nowrap',
          }}
        >
          TOUCHE L
        </span>
      </div>
    </>
  )
}
