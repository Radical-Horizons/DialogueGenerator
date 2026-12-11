/**
 * Accueil de `/scene` sans scène ouverte : board `Bibliotheque`, vue Liste (story 20.26 lot A),
 * et board `Etats` 06 quand il n'y a aucune scène (story 20.5, lot C). Totaux, « REPRENDRE »
 * (dernière scène laissée, `ui.sceneResume`), puis une ligne par scène : titre, extrait,
 * comptes, date et distribution. Filtres et tri : lot B ; collections et lots : lot C.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { UnityDialogueMetadata } from '../../../types/api'
import { getDialogueDisplayTitle } from '../../../utils/formatDialogueTitle'
import { formatSceneLeftAt, readSceneResume, type SceneResume } from '../../../utils/sceneResume'
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignSpeaker,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { isSameScene, sortScenesForBinder } from './sceneRoute'
import {
  sceneCast,
  sceneExcerptView,
  sceneHomeSummary,
  sceneMetaParts,
  type SceneCastEntry,
  type SceneMetaTone,
} from './sceneHomeModel'

export const SCENE_HOME_EMPTY_TITLE = "Aucune scène pour l'instant."
export const SCENE_HOME_EMPTY_TEXT =
  "Une scène réunit un PNJ, un PJ et ce qui doit se passer ; le dialogue s'écrit ensuite, à la main ou avec le modèle."
export const SCENE_HOME_READ_ONLY = 'Lecture seule : la création de scènes demande un compte.'

export interface SceneHomeProps {
  scenes: UnityDialogueMetadata[] | null
  isLoading: boolean
  loadError: boolean
  /** Absent pour l'invité : ni bouton, ni création. */
  onCreateScene?: () => void
  creating: boolean
  createError: string | null
  onOpenScene: (scene: UnityDialogueMetadata) => void
  /** « REPRENDRE » et ↵ : la scène dans la vue où elle a été laissée. */
  onResumeScene?: (resume: SceneResume) => void
  /** Avis en tête (scène demandée introuvable). */
  notice?: string | null
  /** < 768 px : distribution sous le texte, marges réduites. */
  compact?: boolean
}

const monoMeta: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.05em',
  lineHeight: 1.6,
  color: redesignText.muted,
}

const secondaryText: CSSProperties = {
  margin: 0,
  fontSize: '13.5px',
  lineHeight: 1.55,
  color: redesignText.secondary,
}

const META_COLORS: Record<SceneMetaTone, string> = {
  body: redesignText.body,
  pending: redesignState.pending,
  muted: redesignText.muted,
}

const NPC_CHIP_COLORS = [redesignSpeaker.first, redesignSpeaker.second]

function NewSceneButton({ onClick, creating }: { onClick: () => void; creating: boolean }) {
  return (
    <button
      type="button"
      data-testid="scene-home-new"
      onClick={onClick}
      disabled={creating}
      aria-busy={creating || undefined}
      aria-keyshortcuts="Alt+N"
      style={{
        height: 34,
        flex: 'none',
        alignSelf: 'flex-start',
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        padding: '0 14px',
        border: 'none',
        borderRadius: 6,
        background: redesignAccent.fill,
        color: '#ffffff',
        fontFamily: 'inherit',
        fontSize: '13px',
        fontWeight: 600,
        cursor: creating ? 'progress' : 'pointer',
        opacity: creating ? 0.7 : 1,
      }}
    >
      Nouvelle scène
      <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', fontWeight: 400, letterSpacing: '0.05em' }}>
        ALT+N
      </span>
    </button>
  )
}

function ErrorLine({ message }: { message: string }) {
  return (
    <p role="alert" data-testid="scene-home-error" style={{ ...secondaryText, fontSize: '12.5px' }}>
      {message}
    </p>
  )
}

/** Chiffres de la position en mono (board : « réponse <mono>01</mono> · Réussite »). */
function withMonoDigits(text: string): ReactNode[] {
  return text.split(/(\d+)/).map((part, index) =>
    /^\d+$/.test(part) ? (
      <span key={index} style={{ fontFamily: redesignFont.mono, fontSize: '11.5px' }}>
        {part}
      </span>
    ) : (
      part
    ),
  )
}

function ResumeLine({
  resume,
  title,
  onResume,
  compact,
}: {
  resume: SceneResume
  title: string
  onResume: () => void
  compact: boolean
}) {
  const leftAt = formatSceneLeftAt(resume.at)
  return (
    <button
      type="button"
      data-testid="scene-home-resume"
      onClick={onResume}
      aria-keyshortcuts="Enter"
      style={{
        width: '100%',
        // Au téléphone, la position passe sous « REPRENDRE » au lieu d'être tronquée.
        height: compact ? 'auto' : 44,
        minHeight: 44,
        boxSizing: 'border-box',
        display: 'flex',
        flexWrap: compact ? 'wrap' : 'nowrap',
        alignItems: 'center',
        columnGap: 14,
        rowGap: 5,
        padding: compact ? '9px 14px' : '0 14px',
        border: `1px solid ${redesignHairline.strong}`,
        borderRadius: 8,
        background: 'transparent',
        color: 'inherit',
        fontFamily: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      <span
        aria-hidden="true"
        style={{ width: 6, height: 6, flex: 'none', borderRadius: 99, background: redesignAccent.base }}
      />
      <span
        style={{
          flex: 'none',
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.12em',
          color: redesignText.label,
        }}
      >
        REPRENDRE
      </span>
      <span
        style={{
          minWidth: 0,
          ...(compact ? { order: 1, flexBasis: '100%' } : {}),
          fontSize: '13.5px',
          color: redesignText.secondary,
          whiteSpace: compact ? 'normal' : 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        <span style={{ color: redesignText.strong }}>{title}</span> — {withMonoDigits(resume.position)}
      </span>
      <span style={{ flex: 1 }} />
      {leftAt && (
        <span
          style={{
            flex: 'none',
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.06em',
            color: redesignText.muted,
          }}
        >
          {leftAt}
        </span>
      )}
      <span aria-hidden="true" style={{ flex: 'none', fontSize: '15px', color: redesignText.secondary }}>
        ›
      </span>
    </button>
  )
}

function CastChip({ member }: { member: SceneCastEntry }) {
  const npcColor = member.npcIndex !== null ? NPC_CHIP_COLORS[member.npcIndex] : undefined
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
      <span
        aria-hidden="true"
        style={{
          width: 20,
          height: 20,
          flex: 'none',
          borderRadius: 99,
          background: npcColor ?? redesignSurface.nodeHeader,
          color: npcColor ? redesignSurface.canvas : redesignText.body,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: redesignFont.mono,
          fontSize: '10px',
        }}
      >
        {member.initials}
      </span>
      <span
        style={{
          minWidth: 0,
          fontSize: '12.5px',
          color: redesignText.body,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {member.name}
      </span>{' '}
      <span
        style={{
          flex: 'none',
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.08em',
          color: redesignText.label,
        }}
      >
        {member.role === 'pc' ? 'PJ' : 'PNJ'}
      </span>
    </span>
  )
}

const excerptClamp: CSSProperties = {
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  maxWidth: 760,
  color: redesignText.secondary,
}

function SceneRow({
  scene,
  compact,
  onOpen,
}: {
  scene: UnityDialogueMetadata
  compact: boolean
  onOpen: () => void
}) {
  const excerpt = sceneExcerptView(scene.excerpt)
  const meta = sceneMetaParts(scene)
  const cast = sceneCast(scene)
  return (
    <li style={{ borderBottom: `1px solid ${redesignHairline.standard}` }}>
      <button
        type="button"
        data-testid="scene-home-item"
        onClick={onOpen}
        style={{
          width: 'calc(100% + 28px)',
          margin: '0 -14px',
          boxSizing: 'border-box',
          display: compact ? 'flex' : 'grid',
          flexDirection: 'column',
          gridTemplateColumns: 'minmax(0, 1fr) 210px',
          columnGap: 34,
          rowGap: 14,
          padding: '20px 14px',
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
          <span style={{ fontFamily: redesignFont.serif, fontSize: '20px', lineHeight: 1.2, color: redesignText.strong }}>
            {getDialogueDisplayTitle(scene)}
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
              {meta.map((part, index) => (
                <span key={part.text}>
                  <span style={{ color: META_COLORS[part.tone], whiteSpace: 'nowrap' }}>{part.text}</span>
                  {index < meta.length - 1 && <span style={{ color: redesignText.label }}> · </span>}
                </span>
              ))}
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
    </li>
  )
}

function isInteractive(el: Element): boolean {
  return (
    el.closest(
      'input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"], [role="combobox"], [role="button"]',
    ) !== null
  )
}

export function SceneHome({
  scenes,
  isLoading,
  loadError,
  onCreateScene,
  creating,
  createError,
  onOpenScene,
  onResumeScene,
  notice,
  compact = false,
}: SceneHomeProps) {
  const homeRef = useRef<HTMLElement>(null)
  // Lue après montage : la scène qu'on vient de quitter écrit sa reprise en se démontant.
  const [resume, setResume] = useState<SceneResume | null>(null)
  useEffect(() => {
    setResume(readSceneResume())
  }, [])

  const resumeEntry = resume && scenes ? scenes.find((s) => isSameScene(s.filename, resume.sceneId)) : undefined
  const resumable = resume && resumeEntry && onResumeScene ? resume : null

  // ↵ hors champ et hors bouton : reprendre la dernière scène.
  const resumeRef = useRef<(() => void) | null>(null)
  resumeRef.current = resumable && onResumeScene ? () => onResumeScene(resumable) : null
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.isComposing || event.defaultPrevented) return
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const run = resumeRef.current
      if (!run) return
      const el = document.activeElement
      const onHome = !el || el === document.body || (homeRef.current?.contains(el) && !isInteractive(el))
      if (!onHome) return
      event.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const noticeLine = notice ? (
    <p role="alert" style={{ ...secondaryText, fontSize: '13px' }}>
      {notice}
    </p>
  ) : null
  const gutter = compact ? 14 : 40

  // Board `Etats` 06 : le premier écran dit ce qu'est une scène et ne propose qu'un geste.
  if (scenes && scenes.length === 0) {
    return (
      <section
        ref={homeRef}
        data-testid="scene-home"
        aria-label="Accueil"
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: compact ? '20px 14px' : '20px 34px',
        }}
      >
        {noticeLine}
        <h1
          style={{
            margin: '0 0 9px',
            fontFamily: redesignFont.serif,
            fontWeight: 400,
            fontSize: '26px',
            lineHeight: 1.15,
            color: redesignText.strong,
          }}
        >
          {SCENE_HOME_EMPTY_TITLE}
        </h1>
        <p style={{ ...secondaryText, margin: '0 0 20px', maxWidth: 320 }}>{SCENE_HOME_EMPTY_TEXT}</p>
        {onCreateScene ? (
          <NewSceneButton onClick={onCreateScene} creating={creating} />
        ) : (
          <p style={secondaryText}>{SCENE_HOME_READ_ONLY}</p>
        )}
        {createError && (
          <div style={{ marginTop: 9 }}>
            <ErrorLine message={createError} />
          </div>
        )}
      </section>
    )
  }

  const sorted = scenes ? sortScenesForBinder(scenes) : []
  const summary = scenes ? sceneHomeSummary(scenes) : null

  return (
    <section
      ref={homeRef}
      data-testid="scene-home"
      aria-label="Accueil"
      style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}
    >
      <div
        style={{
          flex: 'none',
          padding: `26px ${gutter}px 20px`,
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 20, rowGap: 9, minWidth: 0 }}>
            <h1
              style={{
                margin: 0,
                fontFamily: redesignFont.serif,
                fontWeight: 400,
                fontSize: '34px',
                lineHeight: 1,
                color: redesignText.strong,
              }}
            >
              Scènes
            </h1>
            {summary && (
              <span
                data-testid="scene-home-summary"
                style={{
                  fontFamily: redesignFont.mono,
                  fontSize: '10px',
                  letterSpacing: '0.08em',
                  color: redesignText.label,
                  whiteSpace: 'nowrap',
                }}
              >
                {summary}
              </span>
            )}
          </div>
          {onCreateScene ? (
            <NewSceneButton onClick={onCreateScene} creating={creating} />
          ) : (
            <p style={{ ...secondaryText, fontSize: '12.5px' }}>{SCENE_HOME_READ_ONLY}</p>
          )}
        </div>
        {createError && <ErrorLine message={createError} />}
        {noticeLine}
        {resumable && resumeEntry && (
          <ResumeLine
            resume={resumable}
            title={getDialogueDisplayTitle(resumeEntry)}
            onResume={() => onResumeScene?.(resumable)}
            compact={compact}
          />
        )}
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          padding: `0 ${gutter}px`,
          borderTop: `1px solid ${redesignHairline.standard}`,
        }}
      >
        {isLoading && !scenes && <p style={{ ...secondaryText, padding: '20px 0' }}>Chargement des scènes…</p>}
        {loadError && !scenes && (
          <p role="alert" style={{ ...secondaryText, padding: '20px 0' }}>
            Les scènes n'ont pas pu être lues.
          </p>
        )}
        {sorted.length > 0 && (
          <ol aria-label="Toutes les scènes" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {sorted.map((scene) => (
              <SceneRow key={scene.filename} scene={scene} compact={compact} onOpen={() => onOpenScene(scene)} />
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}
