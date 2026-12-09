/**
 * Bloc de script (board `Main`) : lien depuis la réponse suivie, en-tête (locuteur, état,
 * titre), réplique en serif, puis les réponses du PJ. Un clic dans la réplique (story 18.5b) ou
 * dans le texte d'une réponse (story 18.6) y monte le champ d'écriture ; l'en-tête dit alors
 * « EN ÉCRITURE ». « + Réponse » et la suppression d'une réponse s'y font aussi (lot B).
 */
import type { Ref } from 'react'
import { DialogueLineField } from '../DialogueLineField'
import { useEditingFields } from '../useEditingFields'
import { useChoiceGestures } from '../useChoiceGestures'
import { useFocusAddAfterRemoval } from '../choiceRowGestures'
import { maxChoicesOf } from '../../../utils/stableChoiceId'
import {
  redesignAccent,
  redesignHairline,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import type { ScriptBlock as ScriptBlockModel, ScriptOutcome } from '../../../utils/scriptPath'
import { ScriptResponses } from './ScriptResponses'
import { monoText, scriptAddChoiceButtonStyle } from './scriptModel'

export function ScriptLinkLine({ text }: { text: string }) {
  return (
    <div
      style={{
        ...monoText(),
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        color: redesignText.label,
      }}
    >
      <span aria-hidden="true" style={{ width: 20, height: 1, flex: 'none', background: redesignHairline.strong }} />
      {text}
    </div>
  )
}

export function ScriptSpeakerHeader({
  speaker,
  color,
  status,
  title,
}: {
  speaker: string
  color: string
  status?: { label: string; color: string } | null
  title?: string
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
      <span
        aria-hidden="true"
        data-testid="script-speaker-dot"
        style={{ width: 7, height: 7, flex: 'none', borderRadius: 99, background: color }}
      />
      <span
        style={{
          ...monoText(10.5, '0.09em'),
          color: redesignText.secondary,
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
        }}
      >
        {speaker || 'Locuteur à préciser'}
      </span>
      {status && <span style={{ ...monoText(), color: status.color, whiteSpace: 'nowrap' }}>{status.label}</span>}
      <span style={{ flex: 1 }} />
      {title && (
        <span
          style={{
            minWidth: 0,
            fontSize: '12px',
            color: redesignText.muted,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {title}
        </span>
      )}
    </div>
  )
}

const WRITING_STATUS = { label: 'EN ÉCRITURE', color: redesignAccent.text }

function statusOf(status: unknown): { label: string; color: string } | null {
  if (status === 'accepted') return { label: 'VALIDÉ', color: redesignState.ok }
  if (status === 'pending') return { label: 'À VALIDER', color: redesignState.pending }
  return null
}

export function ScriptBlock({
  block,
  speakerColor,
  playerName,
  onFollow,
  onOpenInGraph,
  articleRef,
  readOnly,
}: {
  block: ScriptBlockModel
  speakerColor: string
  playerName: string
  /** Invité ou sans droit : la réplique se lit, rien ne s'y écrit. */
  readOnly: boolean
  onFollow: (stepIndex: number, choiceIndex: number, outcome?: ScriptOutcome) => void
  /** CTRL+CLIC (hors bouton) : ouvrir la réplique dans le graphe. */
  onOpenInGraph?: (nodeId: string) => void
  articleRef?: Ref<HTMLElement>
}) {
  const { node, title, link, stepIndex, step } = block
  const speaker = typeof node.speaker === 'string' ? node.speaker.trim() : ''
  const choices = Array.isArray(node.choices) ? node.choices : []
  const { editing: writing, onFieldEditingChange } = useEditingFields()
  const { addChoice, removeChoice } = useChoiceGestures(node.id)
  const { addButtonRef, afterRemoval } = useFocusAddAfterRemoval()
  const removeAndRefocus = (choiceKey: string) => {
    if (removeChoice(choiceKey)) afterRemoval()
  }
  const canAdd = !readOnly && choices.length < maxChoicesOf(node)
  return (
    <article
      ref={articleRef}
      data-block={node.id}
      aria-label={`Réplique ${title} de ${speaker || 'locuteur à préciser'}`}
      onClickCapture={(event) => {
        if (!onOpenInGraph || !(event.ctrlKey || event.metaKey)) return
        if ((event.target as Element).closest('button')) return
        // Avant la marge de la réponse, qui suivrait le chemin sur le même clic.
        event.preventDefault()
        event.stopPropagation()
        onOpenInGraph(node.id)
      }}
      style={{ scrollMarginTop: 34 }}
    >
      {link && (
        <div style={{ marginBottom: 14 }}>
          <ScriptLinkLine text={link} />
        </div>
      )}
      <div style={{ marginBottom: 11 }}>
        <ScriptSpeakerHeader
          speaker={speaker}
          color={speakerColor}
          status={writing ? WRITING_STATUS : statusOf(node.status)}
          title={title}
        />
      </div>
      <div style={{ margin: '0 0 14px' }}>
        <DialogueLineField
          nodeId={node.id}
          readOnly={readOnly}
          variant="script"
          label={`Réplique de ${speaker || 'locuteur à préciser'}`}
          acceptEditRequest
          onEditingChange={(editing) => onFieldEditingChange('line', editing)}
        />
      </div>
      {choices.length > 0 && stepIndex !== null ? (
        <ScriptResponses
          nodeId={node.id}
          readOnly={readOnly}
          onEditingChange={onFieldEditingChange}
          choices={choices}
          step={step}
          playerName={playerName}
          onFollow={(choiceIndex, outcome) => onFollow(stepIndex, choiceIndex, outcome)}
          onAdd={canAdd ? addChoice : undefined}
          addButtonRef={addButtonRef}
          onRemove={readOnly ? undefined : removeAndRefocus}
        />
      ) : (
        <div style={{ margin: '20px 0 34px' }}>
          <p style={{ ...monoText(), margin: 0, color: redesignText.label }}>AUCUNE RÉPONSE</p>
          {canAdd && (
            <button
              ref={addButtonRef}
              type="button"
              data-testid="script-add-choice"
              onClick={addChoice}
              style={{ ...scriptAddChoiceButtonStyle, marginTop: 9, paddingLeft: 0 }}
            >
              + Réponse
            </button>
          )}
        </div>
      )}
    </article>
  )
}
