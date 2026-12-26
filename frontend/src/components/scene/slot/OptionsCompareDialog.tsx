/**
 * « comparer les N côte à côte » (story 20.11 lot C) : la vue 2b (`GenerationOptionsColumns`) en
 * dialogue, nourrie par les options de la réplique. Retenir = afficher, Garder, Variante, Éditer =
 * afficher puis ouvrir le champ. L'option affichée se lit telle qu'elle est dans le nœud
 * (retouches comprises) ; les autres, telles qu'elles ont été gardées.
 */
import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { GenerationOptionsColumns } from '../../generation/GenerationOptionsColumns'
import { ModalFocusTrap } from '../../shared/ModalFocusTrap'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import type { ReplyOptions } from '../../../store/writeSlot/model'
import {
  redesignBackdrop,
  redesignControl,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { layer } from '../../../theme/layers'
import { monoText } from '../script/scriptModel'
import { optionDiagnosticsOf, useVariantGeneration, variantBlockedReason } from './optionsModel'

export function OptionsCompareDialog({
  nodeId,
  reply,
  onClose,
}: {
  nodeId: string
  reply: ReplyOptions
  onClose: () => void
}) {
  const node = useGraphStore((state) => state.nodes.find((n) => n.id === nodeId))
  const { sheet } = useSceneSheet()
  const variantJob = useVariantGeneration(nodeId)
  const budgetReached = useWriteSlotStore((state) => state.reachedBudget !== null)
  const speaker = typeof node?.data?.speaker === 'string' ? node.data.speaker : reply.source.speaker

  const diagnostics = useMemo(() => {
    const data = (node?.data ?? {}) as { line?: unknown; choices?: unknown }
    return reply.options.map((option, index) =>
      optionDiagnosticsOf(
        index === reply.shown
          ? {
              line: typeof data.line === 'string' ? data.line : '',
              choices: Array.isArray(data.choices) ? (data.choices as Record<string, unknown>[]) : [],
            }
          : option,
        speaker,
        sheet,
      ),
    )
  }, [reply, node, speaker, sheet])

  const store = useWriteSlotStore.getState()
  return createPortal(
    <ModalFocusTrap onClose={onClose} initialFocus="panel">
      <div
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose()
        }}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: layer.comparison,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
          background: redesignBackdrop.a55,
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Comparer les ${reply.options.length} options`}
          data-testid="reply-options-compare-dialog"
          tabIndex={-1}
          className="dg-focus-panel"
          style={{
            width: 'min(1100px, 100%)',
            maxHeight: '100%',
            overflowY: 'auto',
            boxSizing: 'border-box',
            padding: '14px 20px 20px',
            border: `1px solid ${redesignHairline.strong}`,
            borderRadius: redesignRadius.node,
            background: redesignSurface.panel,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 14 }}>
            <span style={{ ...monoText(10, '0.1em'), color: redesignText.label }}>
              {`COMPARER LES ${reply.options.length} OPTIONS`}
            </span>
            <span style={{ flex: 1 }} />
            <button
              type="button"
              onClick={onClose}
              style={{
                height: 30,
                padding: '0 12px',
                borderRadius: redesignRadius.control,
                border: `1px solid ${redesignControl.border}`,
                background: 'transparent',
                color: redesignText.body,
                fontFamily: 'inherit',
                fontSize: '12.5px',
                cursor: 'pointer',
              }}
            >
              Fermer<span style={{ ...monoText(10, '0.05em'), marginLeft: 9, color: redesignText.label }}>ÉCHAP</span>
            </button>
          </div>
          <GenerationOptionsColumns
            diagnostics={diagnostics}
            retainedIndex={reply.shown}
            canRelaunch={variantBlockedReason(reply, variantJob, budgetReached) === null}
            onRetain={(index) => store.showOption(nodeId, index)}
            onKeep={(index) => {
              store.showOption(nodeId, index)
              onClose()
              void store.keepOption(nodeId)
            }}
            onEdit={(index) => {
              store.showOption(nodeId, index)
              onClose()
              useGraphViewStore.getState().requestNodeEdit(nodeId)
            }}
            onVariant={() => void store.variant(nodeId)}
          />
        </div>
      </div>
    </ModalFocusTrap>,
    document.body,
  )
}
