/**
 * « Pourquoi ? » (story 20.21, board `Discussion`) : ouvre le tiroir Discussion sur la réplique.
 * Actif quand une génération y est rattachée (« ◆ n » = discussions déjà ouvertes), grisé sinon
 * (`aria-disabled`, bordure pointillée) avec la raison en note, montrée au clic. Lecteur : actif,
 * il ouvre le verrou du tiroir sans aucun appel. Absent au téléphone et pour l'invité.
 */
import { useId, useState, type CSSProperties } from 'react'
import { useDiscussionCount } from '../../../hooks/useDiscussionAvailability'
import { useDiscussionStore } from '../../../store/discussionStore'
import { drawerNodeId, useDrawerStore } from '../../../store/drawerStore'
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { layer } from '../../../theme/layers'
import { DISCUSSION_DRAWER_ID, DISCUSSION_LABELS as L } from './discussionLabels'
import { useWhyState } from './discussionAccess'

const srOnly: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
}

export interface WhyButtonProps {
  nodeId: string
  /** Attributs de la carte : hors chaîne de TAB, `nodrag`. */
  buttonProps?: Record<string, unknown>
  className?: string
}

export function WhyButton({ nodeId, buttonProps, className }: WhyButtonProps) {
  const { shown, access, availability } = useWhyState(nodeId)
  const count = useDiscussionCount(nodeId)
  const open = useDrawerStore((s) => drawerNodeId(s, 'discussion') === nodeId)
  const [noteOpen, setNoteOpen] = useState(false)
  const noteId = useId()
  if (!shown) return null

  const active = availability === 'available'
  if (!active) {
    const lost = availability === 'lost'
    return (
      <span style={{ position: 'relative', display: 'inline-flex', flex: 'none' }}>
        <button
          type="button"
          data-testid="why-button"
          data-why="off"
          aria-disabled="true"
          aria-describedby={noteId}
          aria-expanded={noteOpen}
          className={className}
          {...buttonProps}
          onClick={(event) => {
            event.stopPropagation()
            setNoteOpen((value) => !value)
          }}
          onBlur={() => setNoteOpen(false)}
          style={{
            height: 22,
            display: 'flex',
            alignItems: 'center',
            padding: '0 9px',
            borderRadius: 99,
            border: `1px dashed ${redesignHairline.chip}`,
            background: 'transparent',
            color: redesignText.label,
            fontFamily: redesignFont.sans,
            fontSize: '12px',
            cursor: 'not-allowed',
            whiteSpace: 'nowrap',
          }}
        >
          {L.why}
        </button>
        <span
          id={noteId}
          role="note"
          data-testid="why-off-note"
          style={
            noteOpen
              ? {
                  position: 'absolute',
                  top: 28,
                  right: 0,
                  zIndex: layer.inlinePopover,
                  width: 320,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                  padding: '11px 14px',
                  border: `1px solid ${redesignHairline.strong}`,
                  borderRadius: 8,
                  background: redesignSurface.node,
                  textAlign: 'left',
                  whiteSpace: 'normal',
                }
              : srOnly
          }
        >
          <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.08em', color: redesignText.secondary }}>
            {lost ? L.whyLostTitle : L.whyUnavailableTitle}
          </span>
          <span style={{ fontSize: '13px', lineHeight: 1.5, color: redesignText.body }}>
            {lost ? L.whyLostText : L.whyUnavailableText}
          </span>
        </span>
      </span>
    )
  }

  const mark = access === 'writer' && count > 0
  return (
    <button
      type="button"
      data-testid="why-button"
      data-why="on"
      aria-expanded={open}
      aria-controls={DISCUSSION_DRAWER_ID}
      aria-haspopup="dialog"
      className={className}
      {...buttonProps}
      onClick={(event) => {
        event.stopPropagation()
        void useDiscussionStore.getState().open(nodeId, access)
      }}
      style={{
        height: 22,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        padding: '0 9px',
        borderRadius: 99,
        border: `1px solid ${open ? redesignAccent.base : redesignHairline.chip}`,
        background: open ? redesignSurface.nodeHeader : 'transparent',
        color: open ? redesignText.strong : redesignText.body,
        fontFamily: redesignFont.sans,
        fontSize: '12px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      {L.why}
      {mark && (
        <span
          data-testid="why-count"
          aria-label={`${count} discussion${count > 1 ? 's' : ''}`}
          style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.06em', color: open ? redesignAccent.text : redesignText.muted }}
        >
          ◆ {count}
        </span>
      )}
    </button>
  )
}
