import type { Dispatch, SetStateAction } from 'react'
import { useSceneDiagnosticsStore } from '../../../../store/sceneDiagnosticsStore'
import { revealSceneNode } from '../../../../store/utils/revealSceneNode'
import { DIAGNOSTIC_LABELS } from '../../../../utils/sceneDiagnostics'
import type { SceneView } from '../../../../utils/sceneRoute'
import { popoverLinkStyle, statusColors } from '../statusBarStyles'
import { HealthGroup } from './HealthGroup'
import { ProblemRow } from './ProblemRow'

const WARNING_KINDS = ['emptyChoices', 'unreached'] as const

/** Avertissement où « suivante » s'est arrêtée, par sorte. */
export type WarningCursor = Record<(typeof WARNING_KINDS)[number], number>

/** AVERTISSEMENTS : une ligne par sorte ; « suivante » les parcourt sans fermer le popover. */
export function HealthWarnings({
  view,
  cursor,
  setCursor,
}: {
  view: SceneView | undefined
  cursor: WarningCursor
  setCursor: Dispatch<SetStateAction<WarningCursor>>
}) {
  const diagnostics = useSceneDiagnosticsStore((s) => s.diagnostics)
  const total = diagnostics.emptyChoices.length + diagnostics.unreached.length
  if (total === 0) return null

  return (
    <HealthGroup
      label={`AVERTISSEMENTS · ${total.toLocaleString('fr-FR')} — CALCULÉS EN CONTINU`}
      color={statusColors.pending}
    >
      {WARNING_KINDS.map((kind) => {
        const list = diagnostics[kind]
        if (list.length === 0) return null
        const index = cursor[kind] % list.length
        const current = list[index]
        const inScene = `${list.length.toLocaleString('fr-FR')} DANS LA SCÈNE`
        const unreached = kind === 'unreached'
        return (
          <ProblemRow
            key={kind}
            color={statusColors.pending}
            title={current.label}
            where={unreached ? DIAGNOSTIC_LABELS.unreachedWhere : current.where}
            path={unreached ? inScene : `${current.path ?? current.where} · ${inScene}`}
            actions={
              <button
                type="button"
                data-testid={`scene-health-next-${unreached ? 'unreached' : 'empty'}`}
                aria-label={`suivante : ${current.label} — ${current.where}`}
                style={popoverLinkStyle}
                onClick={() => {
                  revealSceneNode(current.nodeId, current.steps, view)
                  setCursor((previous) => ({ ...previous, [kind]: (index + 1) % list.length }))
                }}
              >
                suivante
              </button>
            }
          />
        )
      })}
    </HealthGroup>
  )
}
