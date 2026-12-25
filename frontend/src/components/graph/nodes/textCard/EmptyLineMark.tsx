import type { CSSProperties } from 'react'
import { selectNodeDiagnostic, useSceneDiagnosticsStore } from '../../../../store/sceneDiagnosticsStore'
import { DiagnosticMeta } from '../../../scene/DiagnosticMark'
import { warningMonoStyle } from './cardStyles'

/**
 * « ▲ RÉPLIQUE VIDE » de la carte ; en rouge, point compris, quand les diagnostics de la scène en
 * font une erreur (story 20.14), même libellé que le popover Santé.
 */
export function EmptyLineMark({ nodeId, testId, style }: { nodeId: string; testId?: string; style?: CSSProperties }) {
  const diagnostic = useSceneDiagnosticsStore(selectNodeDiagnostic(nodeId))
  return (
    <span data-testid={testId} style={{ ...warningMonoStyle, ...style }}>
      {diagnostic?.kind === 'empty-line' ? (
        <DiagnosticMeta diagnostic={diagnostic} style={{ fontSize: 'inherit', letterSpacing: 'inherit' }} />
      ) : (
        '▲ RÉPLIQUE VIDE'
      )}
    </span>
  )
}
