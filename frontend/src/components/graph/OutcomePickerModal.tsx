/**
 * Quelle issue relier ? Demandé quand un lien part du port d'une réponse testée entière : la ligne
 * « 4 ISSUES », ou la réponse aux paliers réduits (story 20.8).
 */
import { useEffect, useRef } from 'react'
import {
  redesignBackdrop,
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { layer } from '../../theme/layers'
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../../utils/graphEdgeBuilders'
import { OUTCOME_TEXT_COLORS } from './outcomeColors'

export interface OutcomePickerModalProps {
  isOpen: boolean
  writtenOutcomes: readonly TestOutcomeHandle[]
  onPick: (outcome: TestOutcomeHandle) => void
  onClose: () => void
}

export function OutcomePickerModal({ isOpen, writtenOutcomes, onPick, onClose }: OutcomePickerModalProps) {
  const firstRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!isOpen) return
    const previous = document.activeElement
    firstRef.current?.focus()
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [isOpen])
  if (!isOpen) return null
  return (
    <ModalFocusTrap onClose={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="outcome-picker-title"
        className="nokey"
        onClick={onClose}
        onKeyDown={(event) => {
          // Les raccourcis du graphe viseraient la carte sélectionnée derrière ; ÉCHAP ferme la fenêtre.
          if (event.key !== 'Escape') event.stopPropagation()
        }}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: layer.dialog,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: redesignBackdrop.a50,
        }}
      >
        <div
          // Un clic hors des boutons garde le focus, donc les touches, dans la fenêtre.
          tabIndex={-1}
          className="dg-focus-panel"
          onClick={(event) => event.stopPropagation()}
          style={{
            width: '90%',
            maxWidth: 320,
            padding: 20,
            border: `1px solid ${redesignControl.border}`,
            borderRadius: redesignRadius.node,
            background: redesignSurface.node,
          }}
        >
          <h3 id="outcome-picker-title" style={{ margin: '0 0 14px', fontSize: 15, color: redesignText.strong }}>
            Quelle issue du test relier ?
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {TEST_RESULT_EDGE_CONFIG.map(({ handleId, shortLabel, label }, index) => {
              const written = writtenOutcomes.includes(handleId)
              return (
                <button
                  key={handleId}
                  ref={index === 0 ? firstRef : undefined}
                  type="button"
                  aria-label={written ? `${label}, déjà écrite : sa suite sera remplacée` : label}
                  onClick={() => onPick(handleId)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    minHeight: 34,
                    alignItems: 'center',
                    padding: '0 14px',
                    border: `1px solid ${redesignControl.border}`,
                    borderRadius: redesignRadius.control,
                    background: 'transparent',
                    fontFamily: redesignFont.mono,
                    fontSize: 11,
                    letterSpacing: '0.06em',
                    color: OUTCOME_TEXT_COLORS[handleId],
                    cursor: 'pointer',
                  }}
                >
                  <span>{shortLabel}</span>
                  <span style={{ color: redesignText.muted }}>{written ? 'REMPLACER' : 'À ÉCRIRE'}</span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              marginTop: 14,
              padding: '5px 9px',
              border: 'none',
              background: 'transparent',
              color: redesignText.secondary,
              fontFamily: 'inherit',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            Annuler
          </button>
        </div>
      </div>
    </ModalFocusTrap>
  )
}
