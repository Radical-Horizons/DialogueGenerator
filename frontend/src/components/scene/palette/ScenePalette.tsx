/**
 * Palette CTRL+K de toute l'app (story 20.25, lot C ; board `Palette`) :
 * SCÈNES, RÉPLIQUES DE CETTE SCÈNE, FICHES DU GDD, COMMANDES, et DEMANDER en tête dès qu'une
 * question est tapée (story 20.22) : ↵ ouvre le tiroir « Demander », sans aucun appel au modèle.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import type { Node } from 'reactflow'
import type { UiHelpScreen } from '../../../api/aiConversations'
import * as unityDialoguesAPI from '../../../api/unityDialogues'
import { useAskStore } from '../../../store/askStore'
import { selectIsGuest } from '../../../store/authSelectors'
import { useAuthStore } from '../../../store/authStore'
import { useCommandPaletteStore, type PaletteCommand } from '../../../store/commandPaletteStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { revealSceneNode } from '../../../store/utils/revealSceneNode'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignPalette,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { layer } from '../../../theme/layers'
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts'
import { useMediaQuery } from '../../../hooks/useMediaQuery'
import { useOpenHelp } from '../../../hooks/useOpenHelp'
import { useVisualViewportBottomInsetPx } from '../../../hooks/useVisualViewportBottomInsetPx'
import { fichesHref } from '../../fiches/gddFichesModel'
import { ASK_LABELS } from '../discussion/askLabels'
import { SCENE_TOUCH_TARGET_PX } from '../shell/binderStyles'
import { SCENE_BINDER_QUERY_KEY } from '../../../utils/sceneBinderQuery'
import { GRAPH_SHORTCUT_KEYS } from '../../../utils/graphShortcutKeys'
import { focusIsInModal } from '../../../utils/returnFocus'
import { lazyWithReload } from '../../../utils/lazyWithReload'
import { buildSceneHref, readSceneLocation } from '../../../utils/sceneRoute'
import { SCENE_MEDIUM_QUERY } from '../../../hooks/useSceneBinderLayout'
import { focusReply } from '../compare/focusReply'
import { HighlightSegments } from './HighlightSegments'
import { GRAPH_JUMP_PALETTE_ID } from './paletteCommands'
import { buildPaletteModel, parsePaletteQuery, type PaletteLine, type PaletteRow, type PaletteTarget } from './scenePaletteModel'
import { useGddFicheSearch } from './useGddFicheSearch'

export const SCENE_PALETTE_PLACEHOLDER = 'Chercher une scène, une réplique, une fiche, ou taper > pour une commande'
export const SCENE_PALETTE_GUEST_PLACEHOLDER = 'Chercher une scène, une réplique, ou taper > pour une commande'

export interface ScenePaletteProps {
  /** Scène ouverte et chargée dans le graphe (ses répliques se cherchent) ; `null` ailleurs. */
  openSceneId: string | null
  /** Commandes de l'écran listées avant celles publiées par les composants montés. */
  commands?: readonly PaletteCommand[]
  /** Commandes de l'écran listées après. */
  trailingCommands?: readonly PaletteCommand[]
  /** Écran ouvert, envoyé avec une question sur l'outil ; sans lui, pas de DEMANDER. */
  askScreen?: UiHelpScreen | null
}

/** Chargée avec le graphe, donc déjà là dans une scène ; l'Accueil ne la télécharge pas. */
const ScriptJumpWindow = lazyWithReload(
  'aller-a-replique',
  () => import('./ScriptJumpWindow').then((m) => m.ScriptJumpWindow),
  null,
)

/** Réplique du chemin lu : le Script y défile ; sinon le Graphe s'ouvre sur sa carte, le chemin reste. */
function goToLine(nodeId: string, inScript: boolean): void {
  const stays = revealSceneNode(nodeId, null, inScript ? 'script' : undefined)
  // Une image plus tard : la fenêtre s'est fermée et a rendu le focus.
  requestAnimationFrame(() => focusReply(nodeId))
  // Referme la revue en série, posée sur le Script, qui cacherait la réplique.
  if (stays) useGraphViewStore.getState().requestScriptView()
}

const NO_COMMANDS: readonly PaletteCommand[] = []
const NO_LINES: readonly PaletteLine[] = []

const textOf = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

function graphLines(nodes: readonly Node[]): PaletteLine[] {
  const lines: PaletteLine[] = []
  for (const node of nodes) {
    if (node.type !== 'dialogueNode') continue
    const data = (node.data ?? {}) as { line?: unknown; title?: unknown; speaker?: unknown; choices?: unknown }
    const choices = Array.isArray(data.choices) ? (data.choices as { text?: unknown }[]) : []
    lines.push({
      id: node.id,
      line: textOf(data.line),
      title: textOf(data.title),
      speaker: textOf(data.speaker),
      responses: choices.map((choice) => textOf(choice?.text)),
    })
  }
  return lines
}

const monoMeta: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
}

export function ScenePalette({
  openSceneId,
  commands = NO_COMMANDS,
  trailingCommands = NO_COMMANDS,
  askScreen = null,
}: ScenePaletteProps) {
  const isOpen = useCommandPaletteStore((s) => s.isOpen)
  const [searchParams] = useSearchParams()
  const inScript = openSceneId !== null && readSceneLocation(searchParams).view === 'script'
  // CTRL+J en Script ; dans le Graphe, sa barre le sert.
  const [jumpOpen, setJumpOpen] = useState(false)
  const openJump = useCallback(() => setJumpOpen(true), [])
  const closeJump = useCallback(() => setJumpOpen(false), [])
  useKeyboardShortcuts([
    {
      key: GRAPH_SHORTCUT_KEYS.jumpToNode,
      handler: openJump,
      description: 'Aller à une réplique',
      enabled: () => inScript && !focusIsInModal(),
    },
  ])
  // L'état ouvert est commun à tous les écrans : un démontage sans fermeture (retour arrière)
  // la ferait surgir sur le suivant.
  useEffect(
    () => () => {
      if (useCommandPaletteStore.getState().isOpen) useCommandPaletteStore.getState().close()
    },
    [],
  )
  return (
    <>
      {isOpen && (
        <ScenePaletteDialog
          openSceneId={openSceneId}
          commands={commands}
          trailingCommands={trailingCommands}
          askScreen={askScreen}
          inScript={inScript}
          openScriptJump={openJump}
        />
      )}
      {jumpOpen && inScript && <ScriptJumpWindow onClose={closeJump} onPick={(nodeId) => goToLine(nodeId, true)} />}
    </>
  )
}

interface ScenePaletteDialogProps extends Required<ScenePaletteProps> {
  inScript: boolean
  /** « Aller à une réplique » du Script : la commande du graphe montrerait le Graphe d'abord. */
  openScriptJump: () => void
}

function ScenePaletteDialog({
  openSceneId,
  commands,
  trailingCommands,
  askScreen,
  inScript,
  openScriptJump,
}: ScenePaletteDialogProps) {
  const navigate = useNavigate()
  const { openHelp } = useOpenHelp()
  const close = useCommandPaletteStore((s) => s.close)
  const sources = useCommandPaletteStore((s) => s.commandSources)
  const [query, setQuery] = useState('')
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const returnFocusRef = useRef<Element | null>(null)
  const restoredRef = useRef(false)
  const baseId = useId()

  // Élément d'avant l'ouverture : il retrouve le focus à la fermeture, quelle qu'elle soit.
  useLayoutEffect(() => {
    returnFocusRef.current = document.activeElement
    inputRef.current?.focus({ preventScroll: true })
    return () => {
      if (restoredRef.current) return
      const previous = returnFocusRef.current
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  const restoreFocus = useCallback(() => {
    restoredRef.current = true
    const previous = returnFocusRef.current
    if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
  }, [])

  const scenesQuery = useQuery({
    queryKey: SCENE_BINDER_QUERY_KEY,
    queryFn: () => unityDialoguesAPI.listUnityDialogues(),
  })
  const nodes = useGraphStore((s) => s.nodes)
  const lines = useMemo(() => (openSceneId ? graphLines(nodes) : NO_LINES), [openSceneId, nodes])

  const { commandOnly, text } = parsePaletteQuery(query)
  // L'invité ne lit pas les fiches et ne pose pas de question au modèle.
  const guest = useAuthStore(selectIsGuest)
  const gdd = useGddFicheSearch(commandOnly || guest ? null : text)

  const allCommands = useMemo(() => {
    const published = Object.values(sources).flat()
    const jump = published
      .filter((c) => c.id === GRAPH_JUMP_PALETTE_ID)
      .map((c) => (inScript ? { ...c, run: openScriptJump } : c))
    const rest = published.filter((c) => c.id !== GRAPH_JUMP_PALETTE_ID)
    const help: PaletteCommand = { id: 'nav.help', label: "Ouvrir l'aide", sub: 'Guides et recherche', run: () => openHelp() }
    return [...jump, ...commands, ...rest, ...trailingCommands, ...(guest ? [] : [help])]
  }, [sources, commands, trailingCommands, openHelp, guest, inScript, openScriptJump])

  // DEMANDER : compte, tiroir possible (hôte monté, hors téléphone).
  const askDrawerAllowed = useDrawerStore((s) => s.allowed.ask)
  const askEnabled = askDrawerAllowed && askScreen !== null && !guest

  const model = useMemo(
    () =>
      buildPaletteModel({
        query,
        scenes: scenesQuery.data?.dialogues ?? null,
        openSceneId,
        lines,
        fiches: gdd.result,
        commands: allCommands,
        ask: askEnabled,
      }),
    [query, scenesQuery.data, openSceneId, lines, gdd.result, allCommands, askEnabled],
  )
  // Sélection tenue par clé : des rangées qui arrivent tard (scènes, fiches) ne la déplacent pas.
  const keyIndex = selectedKey === null ? -1 : model.rows.findIndex((row) => row.key === selectedKey)
  const selectedIndex = keyIndex >= 0 ? keyIndex : 0
  const selectIndex = (index: number) => {
    const row = model.rows[index]
    if (row) setSelectedKey(row.key)
  }
  const wide = useMediaQuery(SCENE_MEDIUM_QUERY)
  // Clavier logiciel : les résultats s'arrêtent au-dessus de lui (story 17.4).
  const keyboardInsetPx = useVisualViewportBottomInsetPx(!wide)
  const optionId = (index: number) => `${baseId}-option-${index}`

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-palette-index="${selectedIndex}"]`)
    el?.scrollIntoView?.({ block: 'nearest' })
  }, [selectedIndex])

  const open = useCallback(
    (target: PaletteTarget) => {
      close()
      restoreFocus()
      switch (target.type) {
        case 'scene':
          navigate(buildSceneHref(target.sceneId))
          break
        case 'line':
          goToLine(target.nodeId, inScript)
          break
        case 'fiche':
          navigate(fichesHref(target.category, target.id))
          break
        case 'command':
          target.command.run()
          break
        case 'ask':
          if (askScreen) useAskStore.getState().open({ mode: target.mode, text: target.text, screen: askScreen })
          break
      }
    },
    [close, navigate, restoreFocus, askScreen, inScript],
  )

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      selectIndex(Math.min(model.rows.length - 1, selectedIndex + 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      selectIndex(Math.max(0, selectedIndex - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const row = model.rows[selectedIndex]
      if (row) open(row.target)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
    } else if (event.key === 'Tab') {
      // Le champ est le seul arrêt du dialogue : TAB n'en sort pas.
      event.preventDefault()
    }
  }

  const empty = model.empty && !gdd.pending && !scenesQuery.isLoading
  const askSelected = model.rows[selectedIndex]?.kind === 'ask'
  let rowIndex = 0

  return (
    <div data-testid="scene-palette" style={{ position: 'fixed', inset: 0, zIndex: layer.palette }}>
      <div aria-hidden="true" onClick={close} style={{ position: 'absolute', inset: 0, background: redesignPalette.scrim }} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={guest ? 'Chercher, aller à' : 'Chercher, aller à, demander'}
        onKeyDown={onKeyDown}
        style={{
          position: 'absolute',
          top: 56,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 'min(680px, calc(100vw - 32px))',
          maxHeight: `calc(100vh - ${72 + keyboardInsetPx}px)`,
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          background: redesignSurface.node,
          border: `1px solid ${redesignPalette.border}`,
          borderRadius: redesignRadius.frame,
          boxShadow: redesignPalette.shadow,
          overflow: 'hidden',
          fontFamily: redesignFont.sans,
        }}
      >
        <div
          style={{
            height: 54,
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '0 14px 0 20px',
            borderBottom: `1px solid ${redesignHairline.strong}`,
          }}
        >
          <svg aria-hidden="true" width="15" height="15" viewBox="0 0 15 15" fill="none" stroke={redesignText.secondary} strokeWidth="1.4">
            <circle cx="6.5" cy="6.5" r="5" />
            <path d="M10.2 10.2 L14 14" />
          </svg>
          <input
            ref={inputRef}
            data-testid="scene-palette-input"
            role="combobox"
            aria-expanded="true"
            aria-controls={`${baseId}-results`}
            aria-activedescendant={model.rows.length ? optionId(selectedIndex) : undefined}
            aria-label={guest ? 'Chercher ou aller à' : 'Chercher, aller à ou demander'}
            spellCheck={false}
            autoComplete="off"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelectedKey(null)
            }}
            placeholder={guest ? SCENE_PALETTE_GUEST_PLACEHOLDER : SCENE_PALETTE_PLACEHOLDER}
            className="dg-bare-field"
            style={{
              flex: 1,
              minWidth: 0,
              height: '100%',
              border: 'none',
              background: 'transparent',
              color: redesignText.strong,
              fontFamily: 'inherit',
              fontSize: '16px',
              caretColor: redesignAccent.base,
            }}
          />
          <span
            style={{
              flex: 'none',
              height: 22,
              display: 'flex',
              alignItems: 'center',
              padding: '0 7px',
              borderRadius: redesignRadius.control,
              border: `1px solid ${redesignControl.border}`,
              ...monoMeta,
              color: redesignText.secondary,
            }}
          >
            ÉCHAP
          </span>
        </div>

        <div
          ref={listRef}
          id={`${baseId}-results`}
          role="listbox"
          aria-label="Résultats"
          style={{ flex: '0 1 auto', minHeight: 0, maxHeight: 680, overflowY: 'auto', padding: '0 0 9px' }}
        >
          {empty && (
            <p
              data-testid="scene-palette-empty"
              style={{ margin: 0, padding: '34px 20px', fontSize: '13.5px', lineHeight: 1.55, color: redesignText.secondary }}
            >
              {guest ? 'Aucune scène ni réplique' : 'Aucune scène, réplique ni fiche'} ne contient « {query.trim()} ». Les commandes restent disponibles avec{' '}
              <span style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.body }}>&gt;</span>.
            </p>
          )}
          {model.groups.map((group) => (
            <div key={group.label} role="group" aria-label={group.label}>
              <div
                style={{
                  height: 27,
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'space-between',
                  gap: 14,
                  padding: '0 20px 6px',
                  fontFamily: redesignFont.mono,
                  fontSize: '10px',
                  letterSpacing: '0.12em',
                  color: redesignText.muted,
                }}
              >
                <span>{group.label}</span>
                <span style={{ letterSpacing: '0.06em' }}>{group.count}</span>
              </div>
              {group.rows.map((row) => {
                const index = rowIndex++
                return (
                  <PaletteOption
                    key={row.key}
                    id={optionId(index)}
                    index={index}
                    row={row}
                    on={index === selectedIndex}
                    touch={!wide}
                    onHover={() => setSelectedKey(row.key)}
                    onPick={() => open(row.target)}
                  />
                )
              })}
            </div>
          ))}
        </div>

        <div
          style={{
            height: 36,
            flex: 'none',
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '0 20px',
            borderTop: `1px solid ${redesignHairline.strong}`,
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.08em',
            color: redesignText.muted,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            <span style={{ color: redesignText.body }}>↑↓</span> NAVIGUER · <span style={{ color: redesignText.body }}>↵</span>{' '}
            {askSelected ? 'DEMANDER' : 'OUVRIR'} · <span style={{ color: redesignText.body }}>ÉCHAP</span> FERMER
          </span>
          <span style={{ flex: 1 }} />
          {askSelected ? (
            <span data-testid="scene-palette-ask-cost">{ASK_LABELS.palette.footer}</span>
          ) : (
            <span data-testid="scene-palette-total">
              {model.contentCount} RÉSULTATS · {model.commandCount} COMMANDES
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

interface PaletteOptionProps {
  id: string
  index: number
  row: PaletteRow
  on: boolean
  /** Sous 1024 px : rangées de 44 px (README § 11). */
  touch: boolean
  onHover: () => void
  onPick: () => void
}

function PaletteOption({ id, index, row, on, touch, onHover, onPick }: PaletteOptionProps) {
  const isLine = row.kind === 'line'
  const textColor = on ? redesignText.strong : isLine ? redesignText.dialogue : redesignText.body
  return (
    <div
      id={id}
      role="option"
      aria-selected={on}
      data-palette-index={index}
      data-palette-kind={row.kind}
      onMouseMove={on ? undefined : onHover}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onPick}
      style={{
        ...(row.kind === 'ask'
          ? { minHeight: SCENE_TOUCH_TARGET_PX, padding: '6px 20px' }
          : { height: touch ? SCENE_TOUCH_TARGET_PX : isLine ? 32 : 31, padding: '0 20px' }),
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        background: on ? redesignPalette.selectedBg : 'transparent',
        boxShadow: on ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
        cursor: 'pointer',
      }}
    >
      {row.kind === 'scene' && (
        <span style={{ flex: 1, minWidth: 0, fontSize: '13.5px', color: textColor, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          <HighlightSegments segments={row.segments} />
        </span>
      )}
      {isLine && (
        <span
          style={{
            flex: 1,
            minWidth: 0,
            fontFamily: redesignFont.serif,
            fontSize: '16px',
            color: textColor,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <HighlightSegments segments={row.segments} />
        </span>
      )}
      {row.kind === 'fiche' && (
        <span style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 9, whiteSpace: 'nowrap', overflow: 'hidden' }}>
          <span style={{ flex: 'none', fontSize: '13.5px', color: textColor }}>{row.name}</span>
          <span style={{ minWidth: 0, fontSize: '12.5px', color: redesignText.secondary, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            <HighlightSegments segments={row.segments} />
          </span>
        </span>
      )}
      {row.kind === 'ask' && (
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: '13.5px', color: textColor }}>{row.name}</span>
          <span style={{ fontSize: '12px', color: redesignText.secondary }}>{row.sub}</span>
        </span>
      )}
      {row.kind === 'command' && (
        <span style={{ flex: 1, minWidth: 0, fontSize: '13.5px', color: textColor, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {row.name}
        </span>
      )}
      <span style={{ flex: 'none', display: 'flex', alignItems: 'baseline', gap: 9, whiteSpace: 'nowrap' }}>
        {row.sub && row.kind !== 'ask' && (
          <span style={{ fontSize: '12px', color: redesignText.secondary }}>
            {row.subSegments ? <HighlightSegments segments={row.subSegments} /> : row.sub}
          </span>
        )}
        <span style={{ ...monoMeta, color: row.kind === 'command' ? redesignText.secondary : redesignText.muted }}>{row.meta}</span>
        {on && <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', color: redesignAccent.text }}>↵</span>}
      </span>
    </div>
  )
}
