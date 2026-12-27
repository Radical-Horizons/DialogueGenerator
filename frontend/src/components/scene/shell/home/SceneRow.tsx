import { useState, type CSSProperties } from 'react'
import type { UnityDialogueMetadata } from '../../../../types/api'
import {
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignSurface,
  redesignText,
} from '../../../../theme/redesignTokens'
import { getDialogueDisplayTitle } from '../../../../utils/formatDialogueTitle'
import { lastInteractionWasKeyboard } from '../../../../utils/inputModality'
import { SceneCover } from '../SceneCover'
import { sceneCover } from '../sceneCoverModel'
import { sceneCast, sceneExcerptView, sceneMetaParts } from '../sceneHomeModel'
import { CastChip } from './CastChip'
import { monoMeta } from './homeStyles'
import type { CoverContext, SceneMenuRequest } from './homeTypes'
import { MetaParts } from './MetaParts'
import { SceneCardBody } from './SceneCardBody'
import { SceneCheckbox } from './SceneCheckbox'

const excerptClamp: CSSProperties = {
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  maxWidth: 760,
  color: redesignText.secondary,
}

export function SceneRow({
  scene,
  compact,
  onOpen,
  selection,
  menu,
  cover,
}: {
  scene: UnityDialogueMetadata
  compact: boolean
  onOpen: () => void
  /** Absent pour l'invité : pas de case. */
  selection?: { checked: boolean; onChange: (checked: boolean) => void }
  /** « ⋯ » et clic droit ; absent pour l'invité, qui n'a qu'à ouvrir la scène. */
  menu?: { open: boolean; onOpen: (request: SceneMenuRequest) => void; onClose: () => void }
  /** Vue Couvertures : une carte au lieu d'une ligne, mêmes gestes. */
  cover?: CoverContext
}) {
  const [hover, setHover] = useState(false)
  const [focusWithin, setFocusWithin] = useState(false)
  const excerpt = sceneExcerptView(scene.excerpt)
  const meta = sceneMetaParts(scene)
  const cast = sceneCast(scene)
  const title = getDialogueDisplayTitle(scene)
  const menuShown = compact || hover || focusWithin || menu?.open
  const card = cover !== undefined
  const coverData = cover ? sceneCover(scene, { level: cover.level, index: cover.index }) : null
  const hasCover = coverData !== null && coverData.kind !== 'none'
  return (
    <li
      data-testid="scene-home-row"
      data-view={card ? 'couvertures' : 'liste'}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocusWithin(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusWithin(false)
      }}
      onContextMenu={(event) => {
        if (!menu) return
        event.preventDefault()
        // Touche menu ou MAJ+F10 : le menu prend le focus et le rend à l'élément de la ligne.
        let returnFocus: HTMLElement | null = null
        if (lastInteractionWasKeyboard()) {
          const focused = document.activeElement
          returnFocus =
            focused instanceof HTMLElement && event.currentTarget.contains(focused)
              ? focused
              : event.currentTarget.querySelector<HTMLElement>('[data-testid="scene-home-item"]')
        }
        menu.onOpen({ scene, clientX: event.clientX, clientY: event.clientY, returnFocus })
      }}
      style={
        card
          ? { position: 'relative', minWidth: 0 }
          : {
              position: 'relative',
              borderBottom: `1px solid ${redesignHairline.standard}`,
              ...(compact
                ? {
                    display: 'grid',
                    gridTemplateColumns: `${selection ? '44px ' : ''}minmax(0, 1fr)${menu ? ' 44px' : ''}`,
                    alignItems: 'start',
                    columnGap: 5,
                  }
                : {}),
            }
      }
    >
      {selection && (
        <SceneCheckbox
          checked={selection.checked}
          title={title}
          compact={compact}
          card={card}
          onChange={selection.onChange}
        />
      )}
      {cover && coverData ? (
        <button
          type="button"
          data-testid="scene-home-item"
          onClick={onOpen}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            display: 'grid',
            gridTemplateRows: hasCover ? '150px auto' : 'auto',
            padding: 0,
            border: `1px solid ${redesignHairline.strong}`,
            borderRadius: 10,
            overflow: 'hidden',
            background: redesignSurface.base,
            textAlign: 'left',
            fontFamily: 'inherit',
            color: 'inherit',
            cursor: 'pointer',
          }}
        >
          {hasCover && <SceneCover cover={coverData} washes={cover.washesOf(coverData.tint)} variant="card" />}
          <SceneCardBody
            scene={scene}
            title={title}
            inset={hasCover ? null : { left: selection ? (compact ? 58 : 40) : 16, right: compact ? 58 : 40 }}
          />
        </button>
      ) : (
        <button
          type="button"
          data-testid="scene-home-item"
          onClick={onOpen}
          style={{
            width: compact ? '100%' : 'calc(100% + 28px)',
            margin: compact ? 0 : '0 -14px',
            boxSizing: 'border-box',
            display: compact ? 'flex' : 'grid',
            flexDirection: 'column',
            gridTemplateColumns: 'minmax(0, 1fr) 210px',
            columnGap: 34,
            rowGap: 14,
            padding: compact ? '20px 0' : '20px 14px',
            border: 'none',
            borderRadius: 6,
            background: 'transparent',
            textAlign: 'left',
            fontFamily: 'inherit',
            color: 'inherit',
            cursor: 'pointer',
          }}
        >
          <span style={{ display: 'flex', flexDirection: 'column', gap: 9, minWidth: 0 }}>
            <span
              data-testid="scene-home-title"
              style={{ fontFamily: redesignFont.serif, fontSize: '20px', lineHeight: 1.2, color: redesignText.strong }}
            >
              {title}
            </span>
            {excerpt?.kind === 'speech' && (
              <span
                data-testid="scene-home-excerpt"
                data-kind="speech"
                style={{
                  ...excerptClamp,
                  fontFamily: redesignFont.serif,
                  fontStyle: 'italic',
                  fontSize: '16.5px',
                  lineHeight: 1.5,
                }}
              >
                « {excerpt.text} »
              </span>
            )}
            {excerpt?.kind === 'narration' && (
              <span
                data-testid="scene-home-excerpt"
                data-kind="narration"
                style={{ ...excerptClamp, fontStyle: 'italic', fontSize: '14px', lineHeight: 1.6 }}
              >
                {excerpt.text}
              </span>
            )}
            {meta.length > 0 && (
              <span data-testid="scene-home-meta" style={monoMeta}>
                <MetaParts parts={meta} />
              </span>
            )}
          </span>
          {cast.length > 0 && (
            <span
              data-testid="scene-home-cast"
              role="group"
              aria-label="Distribution"
              style={{ display: 'flex', flexDirection: 'column', gap: 9, paddingTop: compact ? 0 : 2, minWidth: 0 }}
            >
              {cast.map((member) => (
                <CastChip key={`${member.role}:${member.name}`} member={member} />
              ))}
            </span>
          )}
        </button>
      )}
      {menu && (
        <button
          type="button"
          data-testid="scene-home-item-menu"
          aria-label={`Actions sur « ${title} »`}
          aria-haspopup="menu"
          aria-expanded={menu.open}
          onMouseDown={(event) => {
            // Le menu ouvert se ferme au `mousedown` hors de lui : le clic qui suit le rouvrirait.
            if (menu.open) event.stopPropagation()
          }}
          onClick={(event) => {
            if (menu.open) {
              menu.onClose()
              return
            }
            const rect = event.currentTarget.getBoundingClientRect()
            menu.onOpen({ scene, clientX: rect.right - 220, clientY: rect.bottom + 5, returnFocus: event.currentTarget })
          }}
          style={{
            ...(card
              ? { position: 'absolute', right: 9, top: 9, zIndex: 1 }
              : compact
                ? { position: 'relative' }
                : { position: 'absolute', right: -38, top: 20 }),
            width: compact ? 44 : 24,
            height: compact ? 44 : 24,
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 0,
            border: `1px solid ${menu.open ? redesignControl.border : 'transparent'}`,
            borderRadius: 6,
            background: card ? redesignSurface.base : 'transparent',
            color: redesignText.secondary,
            fontSize: '15px',
            lineHeight: 1,
            cursor: 'pointer',
            opacity: menuShown ? 1 : 0,
          }}
        >
          <span aria-hidden="true">⋯</span>
        </button>
      )}
    </li>
  )
}
