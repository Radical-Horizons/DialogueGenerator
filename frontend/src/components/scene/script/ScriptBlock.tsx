/**
 * Bloc de script (board `Main`) : lien depuis la réponse suivie, en-tête (locuteur, état,
 * titre), réplique en serif, puis les réponses du PJ.
 */
import type { Ref } from 'react'
import { DialogueLineText } from '../../shared/DialogueLineText'
import {
  redesignFont,
  redesignHairline,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import type { ScriptBlock as ScriptBlockModel, ScriptOutcome } from '../../../utils/scriptPath'
import { ScriptResponses } from './ScriptResponses'
import { monoText } from './scriptModel'

export const EMPTY_LINE_HINT = 'Réplique vide — elle s’écrit dans le graphe jusqu’à l’écriture dans le Script'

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
}: {
  block: ScriptBlockModel
  speakerColor: string
  playerName: string
  onFollow: (stepIndex: number, choiceIndex: number, outcome?: ScriptOutcome) => void
  /** CTRL+CLIC (hors bouton) : ouvrir la réplique dans le graphe. */
  onOpenInGraph?: (nodeId: string) => void
  articleRef?: Ref<HTMLElement>
}) {
  const { node, title, link, stepIndex, step } = block
  const speaker = typeof node.speaker === 'string' ? node.speaker.trim() : ''
  const line = typeof node.line === 'string' ? node.line : ''
  const choices = Array.isArray(node.choices) ? node.choices : []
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
        <ScriptSpeakerHeader speaker={speaker} color={speakerColor} status={statusOf(node.status)} title={title} />
      </div>
      <div
        style={{
          margin: '0 0 14px',
          fontFamily: redesignFont.serif,
          fontSize: '19px',
          lineHeight: 1.6,
          color: line.trim() ? redesignText.dialogue : redesignText.muted,
        }}
      >
        {line.trim() ? (
          <DialogueLineText
            text={line}
            narrationStyle={{ margin: '3px 0', fontFamily: redesignFont.sans, fontSize: '15px' }}
          />
        ) : (
          EMPTY_LINE_HINT
        )}
      </div>
      {choices.length > 0 && stepIndex !== null ? (
        <ScriptResponses
          choices={choices}
          step={step}
          playerName={playerName}
          onFollow={(choiceIndex, outcome) => onFollow(stepIndex, choiceIndex, outcome)}
        />
      ) : (
        <p style={{ ...monoText(), margin: '20px 0 34px', color: redesignText.label }}>AUCUNE RÉPONSE</p>
      )}
    </article>
  )
}
