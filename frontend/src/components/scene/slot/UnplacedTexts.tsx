/**
 * Textes reçus sans place (story 20.29) : payés, mais leur réponse a disparu, a été reliée ailleurs,
 * ou la réplique avait déjà quatre options. Au-dessus du Script et du Graphe, téléphone compris ;
 * chacun reste lisible et copiable jusqu'à « Écarter ». Rien ici n'est écrit dans la scène.
 */
import { useState } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import {
  receivedTextToCopy,
  useReceivedTextsStore,
  type ReceivedText,
} from '../../../store/receivedTexts'
import { redesignHairline, redesignState, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { formatCost } from '../../../utils/formatCurrency'
import { DialogueLineText } from '../../shared/DialogueLineText'
import { monoText } from '../script/scriptModel'
import { useScenePhone } from '../../../hooks/useSceneBinderLayout'
import { secondaryButtonFor } from './slotStyles'
import { UNPLACED_LABELS } from './unplacedLabels'

function UnplacedText({ text }: { text: ReceivedText }) {
  const phone = useScenePhone()
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(receivedTextToCopy(text))
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }
  return (
    <li
      data-testid="unplaced-text"
      style={{ display: 'flex', flexDirection: 'column', gap: 9, padding: '9px 0', borderTop: `1px solid ${redesignHairline.standard}` }}
    >
      <span style={{ fontSize: '12px', color: redesignText.secondary }}>
        {text.speaker && <span style={{ color: redesignText.body }}>{text.speaker} · </span>}
        {UNPLACED_LABELS.reasons[text.reason]}{' '}
        {typeof text.costUsd === 'number' && (
          <span style={{ ...monoText(10, '0.05em'), color: redesignText.muted }}>{formatCost(text.costUsd, 'USD')}</span>
        )}
      </span>
      <div data-testid="unplaced-line" style={{ fontSize: '15px', lineHeight: 1.6, color: redesignText.dialogue, userSelect: 'text' }}>
        <DialogueLineText text={text.line} />
      </div>
      {text.choices.length > 0 && (
        <ol aria-label="Réponses reçues" style={{ margin: 0, paddingLeft: 20, fontSize: '13px', lineHeight: 1.5, color: redesignText.body, userSelect: 'text' }}>
          {text.choices.map((choice, index) => (
            <li key={index}>{choice}</li>
          ))}
        </ol>
      )}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 9 }}>
        <button type="button" data-testid="unplaced-copy" onClick={() => void copy()} style={secondaryButtonFor(phone)}>
          {copyState === 'copied' ? UNPLACED_LABELS.copied : UNPLACED_LABELS.copy}
        </button>
        <button
          type="button"
          data-testid="unplaced-dismiss"
          onClick={() => useReceivedTextsStore.getState().dismiss(text.id)}
          style={secondaryButtonFor(phone)}
        >
          {UNPLACED_LABELS.dismiss}
        </button>
        <span role="status" style={{ fontSize: '12px', color: redesignState.error }}>
          {copyState === 'failed' ? UNPLACED_LABELS.copyFailed : ''}
        </span>
      </div>
    </li>
  )
}

export function UnplacedTexts() {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  const all = useReceivedTextsStore((state) => state.texts)
  const texts = all.filter((text) => text.dialogueId === dialogueId)
  if (texts.length === 0) return null
  return (
    <section
      aria-label="Textes reçus sans place"
      data-testid="unplaced-texts"
      style={{
        flex: 'none',
        maxHeight: '40%',
        overflowY: 'auto',
        boxSizing: 'border-box',
        padding: '9px 20px',
        background: redesignSurface.node,
        borderBottom: `1px solid ${redesignHairline.strong}`,
      }}
    >
      <h2 style={{ ...monoText(10, '0.1em'), margin: '0 0 9px', fontWeight: 400, color: redesignState.pending }}>
        {UNPLACED_LABELS.title(texts.length)}
      </h2>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {texts.map((text) => (
          <UnplacedText key={text.id} text={text} />
        ))}
      </ul>
    </section>
  )
}
