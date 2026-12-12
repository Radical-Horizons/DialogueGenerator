/**
 * Bloc de script (board `Main`) : lien depuis la réponse suivie, en-tête (locuteur, état,
 * titre), réplique en serif, puis les réponses du PJ. Un clic dans la réplique (story 18.5b), dans
 * le texte d'une réponse (story 18.6), sur le locuteur ou le titre (story 18.7) y monte le champ
 * d'écriture ; l'en-tête dit alors « EN ÉCRITURE ». « + Réponse » et la suppression d'une réponse
 * s'y font aussi (lot B).
 *
 * Au clavier (story 18.9), TAB dans un champ ouvert ou sur un bouton du bloc suit la même chaîne que
 * la carte : locuteur, titre, réplique, chaque réponse et ses boutons, « + Réponse ». Au-delà des
 * bouts, TAB garde le sens du Script (suite vide suivante, `onChainBoundary`).
 */
import { useMemo, type ReactNode, type Ref } from 'react'
import { DialogueLineField } from '../DialogueLineField'
import { GeneratedTintContext } from '../../shared/generatedTint'
import { generatedCostLabel, useGeneratedProvenance } from '../../../store/writeSlotStore'
import { DialogueSpeakerField } from '../DialogueSpeakerField'
import { DialogueTitleField } from '../DialogueTitleField'
import { useGraphStore } from '../../../store/graphStore'
import { useEditingFields } from '../useEditingFields'
import { useChoiceGestures } from '../useChoiceGestures'
import { useFocusAddAfterRemoval } from '../choiceRowGestures'
import {
  chainStopProps,
  FIELD_CHAIN_ATTR,
  FieldChainContext,
  handleFieldChainKeyDown,
  type FieldChainHost,
} from '../fieldChain'
import { maxChoicesOf } from '../../../utils/stableChoiceId'
import {
  redesignAccent,
  redesignHairline,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import {
  scriptTitleFallback,
  type ScriptBlock as ScriptBlockModel,
  type ScriptOutcome,
} from '../../../utils/scriptPath'
import { ScriptResponses } from './ScriptResponses'
import { choiceNextSpeaker, monoText, scriptAddChoiceButtonStyle } from './scriptModel'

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

const NO_SPEAKER = 'Locuteur à préciser'

export function ScriptSpeakerHeader({
  speaker,
  color,
  status,
  title,
}: {
  /** Nom en lecture (emplacement à écrire), ou champ du bloc. */
  speaker: ReactNode
  color: string
  status?: { label: string; color: string } | null
  title?: ReactNode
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
          display: 'flex',
          minWidth: 0,
          color: redesignText.secondary,
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
        }}
      >
        {speaker || NO_SPEAKER}
      </span>
      {status && (
        <span style={{ ...monoText(), flex: 'none', color: status.color, whiteSpace: 'nowrap' }}>{status.label}</span>
      )}
      <span style={{ flex: 1 }} />
      {title && (
        <span style={{ display: 'flex', minWidth: 0, fontSize: '12px', color: redesignText.muted }}>{title}</span>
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
  onChainBoundary,
  articleRef,
  readOnly,
  speakerOf,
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
  /** TAB au-delà du premier ou du dernier arrêt de la chaîne : vrai si le Script l'a pris. */
  onChainBoundary?: (backwards: boolean) => boolean
  /** Fiche à deux PNJ ou plus : locuteur d'une réplique, pour « → NOM » (story 20.10). */
  speakerOf?: (nodeId: string) => unknown
}) {
  const { node, title, link, stepIndex, step } = block
  const speaker = typeof node.speaker === 'string' ? node.speaker.trim() : ''
  const titleFallback = scriptTitleFallback(node)
  /** Les champs écrivent dans le graphe : une réplique qui n'y est pas garde un en-tête en lecture. */
  const inGraph = useGraphStore((state) => state.nodes.some((n) => n.id === node.id))
  const choices = Array.isArray(node.choices) ? node.choices : []
  const { editing: writing, onFieldEditingChange } = useEditingFields()
  const { addChoice, removeChoice } = useChoiceGestures(node.id)
  const { addButtonRef, afterRemoval } = useFocusAddAfterRemoval()
  const removeAndRefocus = (choiceKey: string) => {
    if (removeChoice(choiceKey)) afterRemoval()
  }
  const canAdd = !readOnly && choices.length < maxChoicesOf(node)
  const chainHost = useMemo<FieldChainHost>(() => ({ chain: true, tabbable: true }), [])
  const generated = useGeneratedProvenance(node.id)
  const line = typeof node.line === 'string' ? node.line : ''
  return (
    <FieldChainContext.Provider value={chainHost}>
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
      {...{ [FIELD_CHAIN_ATTR]: '' }}
      onKeyDownCapture={(event) =>
        handleFieldChainKeyDown(event, {
          fromReads: false,
          onBoundary: (backwards) => onChainBoundary?.(backwards) ?? false,
        })
      }
      style={{ scrollMarginTop: 34 }}
    >
      {link && (
        <div style={{ marginBottom: 14 }}>
          <ScriptLinkLine text={link} />
        </div>
      )}
      <div style={{ marginBottom: 11 }}>
        <ScriptSpeakerHeader
          speaker={
            inGraph ? (
              <DialogueSpeakerField
                nodeId={node.id}
                readOnly={readOnly}
                placeholder={NO_SPEAKER}
                onEditingChange={(editing) => onFieldEditingChange('speaker', editing)}
              />
            ) : (
              speaker
            )
          }
          color={speakerColor}
          status={writing ? WRITING_STATUS : statusOf(node.status)}
          title={
            inGraph ? (
              <DialogueTitleField
                nodeId={node.id}
                readOnly={readOnly}
                fallbackText={titleFallback.text}
                placeholder={titleFallback.placeholder}
                emptyReadOnly={titleFallback.placeholder}
                onEditingChange={(editing) => onFieldEditingChange('title', editing)}
              />
            ) : (
              title
            )
          }
        />
      </div>
      <div style={{ margin: '0 0 14px' }}>
        <GeneratedTintContext.Provider value={generated !== null && Boolean(line) && generated.line === line}>
        <DialogueLineField
          nodeId={node.id}
          readOnly={readOnly}
          variant="script"
          label={`Réplique de ${speaker || 'locuteur à préciser'}`}
          acceptEditRequest
          onEditingChange={(editing) => onFieldEditingChange('line', editing)}
        />
        </GeneratedTintContext.Provider>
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
          nextSpeakerOf={speakerOf ? (choice) => choiceNextSpeaker(choice, speaker, speakerOf) : undefined}
        />
      ) : (
        <div style={{ margin: '20px 0 34px' }}>
          <p style={{ ...monoText(), margin: 0, color: redesignText.label }}>AUCUNE RÉPONSE</p>
          {canAdd && (
            <button
              ref={addButtonRef}
              type="button"
              data-testid="script-add-choice"
              {...chainStopProps}
              onClick={addChoice}
              style={{ ...scriptAddChoiceButtonStyle, marginTop: 9, paddingLeft: 0 }}
            >
              + Réponse
            </button>
          )}
        </div>
      )}
      {generated && node.status === 'pending' && (
        <p data-testid="script-generated-cost" style={{ ...monoText(10, '0.05em'), margin: '-20px 0 34px', color: redesignText.muted }}>
          {generatedCostLabel(generated)}
        </p>
      )}
    </article>
    </FieldChainContext.Provider>
  )
}
