/**
 * MODÈLE de la barre d'état : modèle de session (`llmStore`), celui de toutes les générations
 * du graphe. Le niveau de raisonnement se règle dans le tiroir Contexte (story 20.25).
 */
import { useEffect, useMemo } from 'react'
import { useLLMStore } from '../../../store/llmStore'
import { MODEL_TIER_DESCRIPTIONS } from '../../../constants'
import { redesignAccent, redesignFont, redesignText } from '../../../theme/redesignTokens'
import { ShrinkableLabel, StatusBarPopover, StatusPopoverHeader } from './StatusBarPopover'

export const SCENE_MODEL_POPOVER_ID = 'scene-model-popover'

interface Props {
  open: boolean
  onToggle: () => void
  onClose: () => void
  /** Barre d'état réduite (< 768 px) : popover tenu dans la fenêtre. */
  compact?: boolean
}

export function SceneModelPopover({ open, onToggle, onClose, compact = false }: Props) {
  const model = useLLMStore((s) => s.model)
  const availableModels = useLLMStore((s) => s.availableModels)
  const setModel = useLLMStore((s) => s.setModel)
  const setProvider = useLLMStore((s) => s.setProvider)
  const loadModels = useLLMStore((s) => s.loadModels)

  useEffect(() => {
    if (availableModels.length === 0) void loadModels()
  }, [availableModels.length, loadModels])

  const current = useMemo(
    () => availableModels.find((m) => m.api_identifier === model),
    [availableModels, model],
  )
  const label = (current?.display_name ?? model).toUpperCase()

  return (
    <StatusBarPopover
      compact={compact}
      id={SCENE_MODEL_POPOVER_ID}
      label="Modèle"
      open={open}
      onToggle={onToggle}
      onClose={onClose}
      width={300}
      buttonTestId="scene-model-button"
      shrinkable
      buttonContent={
        <>
          <ShrinkableLabel>{label}</ShrinkableLabel>
          <span aria-hidden="true">{open ? '▾' : '▴'}</span>
        </>
      }
    >
      <div style={{ padding: '14px 14px 9px 20px' }}>
        <StatusPopoverHeader title="MODÈLE" onClose={onClose} />
      </div>
      <div style={{ padding: '0 0 9px', maxHeight: '60vh', overflowY: 'auto' }}>
        {availableModels.length === 0 && (
          <p style={{ margin: 0, padding: '5px 20px', fontSize: '12.5px', color: redesignText.muted }}>
            Aucun modèle disponible — vérifier la configuration LLM.
          </p>
        )}
        {availableModels.map((m) => {
          const selected = m.api_identifier === model
          return (
            <button
              key={m.api_identifier}
              type="button"
              aria-pressed={selected}
              data-testid={`scene-model-option-${m.api_identifier}`}
              onClick={() => {
                setProvider(m.client_type)
                setModel(m.api_identifier)
                onClose()
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                padding: '7px 14px 7px 20px',
                border: 'none',
                background: selected ? redesignAccent.selectedBg : 'transparent',
                cursor: 'pointer',
                textAlign: 'left',
                fontFamily: redesignFont.sans,
              }}
            >
              <span style={{ flex: 1, minWidth: 0 }}>
                <span
                  style={{ display: 'block', fontSize: '13px', color: selected ? redesignText.strong : redesignText.row }}
                >
                  {m.display_name}
                </span>
                {MODEL_TIER_DESCRIPTIONS[m.api_identifier] && (
                  <span style={{ display: 'block', fontSize: '12px', color: redesignText.muted, marginTop: 1 }}>
                    {MODEL_TIER_DESCRIPTIONS[m.api_identifier]}
                  </span>
                )}
              </span>
              <span aria-hidden="true" style={{ width: 14, flex: 'none', color: redesignAccent.base, fontSize: '13px' }}>
                {selected ? '✓' : ''}
              </span>
            </button>
          )
        })}
      </div>
    </StatusBarPopover>
  )
}
