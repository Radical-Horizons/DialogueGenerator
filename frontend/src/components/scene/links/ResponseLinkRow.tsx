/**
 * Rangée « Suite » du popover d'une réponse ou d'une réplique sans réponse : où elle mène,
 * « Relier à… » et « Délier ». Une rangée par issue quand la réponse porte un test.
 */
import { useRef, useState, type CSSProperties } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { STORE_UNDO_ATTRIBUTE } from '../../../hooks/useKeyboardShortcuts'
import { redesignState, redesignText } from '../../../theme/redesignTokens'
import { choiceHasNonemptyTest, isIntendedEnd, type SlotChoice } from '../../../utils/graphChoiceLabels'
import { TEST_RESULT_EDGE_CONFIG } from '../../../utils/graphEdgeBuilders'
import { textCardLabel } from '../../../utils/textCardLayout'
import { useTouchDensity } from '../choiceRowGestures'
import { mechanicsLinkButtonStyle } from '../mechanics/mechanicChipsModel'
import { SCENE_TOUCH_TARGET_GAP_PX, SCENE_TOUCH_TARGET_PX } from '../shell/binderStyles'
import { LinkTargetPicker } from './LinkTargetPicker'
import { linkResponse, linkTargetOf, unlinkResponse, type ResponseLink } from './responseLink'

const touchButtonStyle: CSSProperties = { minHeight: SCENE_TOUCH_TARGET_PX, minWidth: SCENE_TOUCH_TARGET_PX }

export function ResponseLinkRow({
  link,
  label,
  subject,
  openText = 'à écrire',
  defaultPicking = false,
}: {
  link: ResponseLink
  label: string
  /** Ce qui se relie, dans le nom des boutons : « la réponse 01 », « la suite ». */
  subject: string
  /** Résumé sans lien : « à écrire », ou « fin voulue ». */
  openText?: string
  /** Liste ouverte d'emblée. */
  defaultPicking?: boolean
}) {
  const target = useGraphStore((s) => linkTargetOf(s.nodes.find((node) => node.id === link.nodeId)?.data, link))
  const targetName = useGraphStore((s) => {
    const node = target === null ? undefined : s.nodes.find((candidate) => candidate.id === target)
    return node ? textCardLabel(node) : null
  })
  const [picking, setPicking] = useState(defaultPicking)
  const linkButton = useRef<HTMLButtonElement>(null)
  const touch = useTouchDensity()
  const buttonStyle = touch ? { ...mechanicsLinkButtonStyle, ...touchButtonStyle } : mechanicsLinkButtonStyle
  const missing = target !== null && targetName === null
  const summary = target === null ? openText : missing ? `${target} · absente de la scène` : `→ ${targetName}`
  return (
    <>
      <span style={{ color: redesignText.secondary }}>{label}</span>
      <span
        data-testid="response-link-summary"
        title={summary}
        style={{
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          color: missing ? redesignState.error : redesignText.body,
        }}
      >
        {summary}
      </span>
      <span
        {...{ [STORE_UNDO_ATTRIBUTE]: '' }}
        style={{ display: 'flex', justifyContent: 'flex-end', gap: touch ? SCENE_TOUCH_TARGET_GAP_PX : 9 }}
      >
        {target !== null && (
          <button
            type="button"
            aria-label={`Délier ${subject}`}
            onClick={() => {
              // Le bouton part avec le lien : le focus reste dans la rangée.
              if (unlinkResponse(link)) linkButton.current?.focus({ preventScroll: true })
            }}
            style={buttonStyle}
          >
            Délier
          </button>
        )}
        <button
          ref={linkButton}
          type="button"
          aria-label={`Relier à… : ${subject}`}
          aria-expanded={picking}
          // Le champ se ferme au `mousedown` d'un clic dehors : sans cela, ce clic le rouvrirait.
          onMouseDown={(event) => {
            if (picking) event.stopPropagation()
          }}
          onClick={() => setPicking((open) => !open)}
          style={buttonStyle}
        >
          Relier à…
        </button>
      </span>
      {picking && (
        <div style={{ gridColumn: '1 / -1', minWidth: 0 }}>
          <LinkTargetPicker
            sourceId={link.nodeId}
            value={target}
            label={`Relier ${subject} à`}
            onPick={(targetId) => linkResponse(link, targetId)}
            onClose={(restoreFocus) => {
              if (restoreFocus) linkButton.current?.focus({ preventScroll: true })
              setPicking(false)
            }}
          />
        </div>
      )}
    </>
  )
}

/** Suite d'une réponse : une rangée, ou une par issue de son test. */
export function ChoiceLinkRows({
  nodeId,
  choiceKey,
  num,
  choice,
}: {
  nodeId: string
  choiceKey: string
  /** Numéro affiché de la réponse (« 01 »). */
  num: string
  choice: SlotChoice
}) {
  if (!choiceHasNonemptyTest(choice)) {
    return (
      <ResponseLinkRow
        link={{ nodeId, choiceKey }}
        label="Suite"
        subject={`la réponse ${num}`}
        openText={isIntendedEnd(choice) ? 'fin voulue' : undefined}
      />
    )
  }
  return (
    <>
      {TEST_RESULT_EDGE_CONFIG.map(({ handleId, label }) => (
        <ResponseLinkRow
          key={handleId}
          link={{ nodeId, choiceKey, outcome: handleId }}
          label={label}
          subject={`l’issue « ${label} » de la réponse ${num}`}
        />
      ))}
    </>
  )
}
