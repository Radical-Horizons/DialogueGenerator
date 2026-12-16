/**
 * Marque d'erreur d'une réponse (story 20.14, board `Problemes` 02) : point rouge et état mono
 * (« VIDE MAIS RELIÉE », « SUITE INTROUVABLE ») à la place de l'état de la réponse, sous-ligne
 * (« → MÈNE À « titre » », « → id · ABSENTE DE LA SCÈNE ») et corrections « Écrire la réponse » /
 * « Délier ». Lue dans `sceneDiagnosticsStore`, même source que le popover ; partagée par le
 * Script et la carte.
 */
import type { CSSProperties } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { useGraphViewStore } from '../../store/graphViewStore'
import { flushSceneDiagnostics } from '../../store/sceneDiagnosticsStore'
import { redesignFont, redesignState, redesignText } from '../../theme/redesignTokens'
import type { SceneDiagnostic } from '../../utils/sceneDiagnostics'
import { chainStopProps } from './fieldChain'

const monoMeta: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.05em',
}

/** État mono de la réponse en erreur, précédé du point rouge de 6 px. */
export function DiagnosticMeta({ diagnostic, style }: { diagnostic: SceneDiagnostic; style?: CSSProperties }) {
  return (
    <span
      data-testid="diagnostic-meta"
      data-diagnostic={diagnostic.kind}
      style={{ ...monoMeta, display: 'inline-flex', alignItems: 'center', gap: 5, color: redesignState.error, whiteSpace: 'nowrap', ...style }}
    >
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 99, background: redesignState.error, flex: 'none' }} />
      {diagnostic.meta}
    </span>
  )
}

const fixButtonStyle = (strong: boolean): CSSProperties => ({
  border: 'none',
  background: 'transparent',
  padding: 0,
  fontFamily: redesignFont.sans,
  fontSize: '12px',
  color: strong ? redesignText.body : redesignText.secondary,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
})

/** Sous-ligne et corrections, sous le texte de la réponse. */
export function DiagnosticFixes({
  diagnostic,
  readOnly,
  num,
  tabIndex,
}: {
  diagnostic: SceneDiagnostic
  readOnly: boolean
  num: string
  /** Carte du graphe : un seul arrêt de TAB, ses boutons en `-1` (story 18.9). */
  tabIndex?: number
}) {
  const canWrite = diagnostic.kind === 'empty-linked-choice' && diagnostic.choiceKey !== null
  const canUnlink = diagnostic.unlinkFields.length > 0
  return (
    <span
      data-testid="diagnostic-fixes"
      onClick={(event) => event.stopPropagation()}
      style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 5 }}
    >
      {diagnostic.sub && (
        <span data-testid="diagnostic-sub" style={{ ...monoMeta, color: redesignText.secondary, overflowWrap: 'anywhere' }}>
          {diagnostic.sub}
        </span>
      )}
      {!readOnly && (canWrite || canUnlink) && (
        <span style={{ display: 'flex', gap: 9 }}>
          {canWrite && (
            <button
              type="button"
              {...chainStopProps}
              data-testid="diagnostic-write"
              tabIndex={tabIndex}
              aria-label={`Écrire la réponse ${num}`}
              className="nodrag nopan"
              style={fixButtonStyle(true)}
              onClick={() =>
                useGraphViewStore.getState().requestChoiceEdit(diagnostic.nodeId, diagnostic.choiceKey as string)
              }
            >
              Écrire la réponse
            </button>
          )}
          {canUnlink && (
            <button
              type="button"
              {...chainStopProps}
              data-testid="diagnostic-unlink"
              tabIndex={tabIndex}
              aria-label={`Délier la réponse ${num}`}
              className="nodrag nopan"
              style={fixButtonStyle(false)}
              onClick={() => {
                useGraphStore
                  .getState()
                  .unlinkChoiceTarget(diagnostic.nodeId, diagnostic.choiceKey, diagnostic.unlinkFields)
                flushSceneDiagnostics()
              }}
            >
              Délier
            </button>
          )}
        </span>
      )}
    </span>
  )
}
