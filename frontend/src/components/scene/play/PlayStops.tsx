/** Là où la partie s'arrête : une suite pas encore écrite, ou la fin de la scène. */
import type { CSSProperties, RefObject } from 'react'
import { useSceneTargetHeight } from '../../../hooks/useSceneBinderLayout'
import { useReadOnlyReason } from '../../../hooks/useSceneReadOnly'
import { redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { monoText } from '../script/scriptModel'
import { InactiveAction } from '../../shared/InactiveAction'
import { endTextStyle, keyHintStyle, toolButtonStyle } from './playModel'
import type { PlayActions } from './usePlayActions'

const endBoxStyle: CSSProperties = {
  marginTop: 34,
  border: `1px dashed ${redesignHairline.keycap}`,
  borderRadius: 8,
  padding: 20,
  display: 'flex',
  flexDirection: 'column',
  gap: 9,
}

const actionStyle = (height: number): CSSProperties => ({
  ...toolButtonStyle(height),
  gap: 9,
  padding: '0 12px',
})

export function PlayMissing({
  choiceIndex,
  parentNodeId,
  sectionRef,
  canGoBack,
  compact,
  actions: { back, openInScript },
}: {
  /** Réponse sans suite ; `null` quand c'est la réplique elle-même. */
  choiceIndex: number | null
  parentNodeId: string
  sectionRef: RefObject<HTMLElement>
  canGoBack: boolean
  compact: boolean
  actions: PlayActions
}) {
  const action = actionStyle(useSceneTargetHeight(30))
  const readOnlyReason = useReadOnlyReason()
  return (
    <section ref={sectionRef} aria-label="Fin de ce qui est écrit" data-testid="play-missing" style={endBoxStyle}>
      <span style={{ ...monoText(10, '0.08em'), color: redesignText.label }}>
        {choiceIndex === null
          ? 'SUITE DE LA RÉPLIQUE — À ÉCRIRE'
          : `SUITE DE LA RÉPONSE ${choiceIndex + 1} — À ÉCRIRE`}
      </span>
      <p style={endTextStyle}>
        {choiceIndex === null
          ? "La partie s'arrête ici : la suite de cette réplique n'est pas encore écrite."
          : "La partie s'arrête ici : la suite de cette réponse n'est pas encore écrite."}
      </p>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 9, marginTop: 5 }}>
        <InactiveAction reason={readOnlyReason}>
          <button type="button" onClick={() => openInScript(parentNodeId)} style={action}>
            Écrire la suite dans le script{!compact && <span style={keyHintStyle}>CTRL+CLIC</span>}
          </button>
        </InactiveAction>
        {canGoBack && (
          <button type="button" onClick={back} style={action}>
            {compact ? 'Choisir une autre réponse' : "↶ Revenir à la réponse précédente"}
          </button>
        )}
      </div>
    </section>
  )
}

export function PlayEnd({
  coverage,
  sectionRef,
  compact,
  onRestart,
}: {
  coverage: { tested: number; testable: number } | null
  sectionRef: RefObject<HTMLElement>
  compact: boolean
  onRestart: () => void
}) {
  const action = actionStyle(useSceneTargetHeight(30))
  return (
    <section ref={sectionRef} aria-label="Fin de la scène" data-testid="play-end" style={endBoxStyle}>
      <span style={{ ...monoText(10, '0.08em'), color: redesignText.label }}>FIN DE LA SCÈNE</span>
      <p style={endTextStyle}>La scène se termine ici.</p>
      {coverage && coverage.testable > 0 && (
        <span data-testid="play-end-coverage" style={{ ...monoText(10, '0.08em'), color: redesignText.secondary }}>
          RÉPONSES TESTÉES {coverage.tested} / {coverage.testable}
        </span>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 5 }}>
        <button type="button" onClick={onRestart} style={action}>
          Rejouer depuis le début{!compact && <span style={keyHintStyle}>R</span>}
        </button>
      </div>
    </section>
  )
}
