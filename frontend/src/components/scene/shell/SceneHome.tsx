/**
 * Accueil de `/scene` sans scène ouverte : board `Bibliotheque`, vue Liste (story 20.26 lot A),
 * et board `Etats` 06 quand il n'y a aucune scène (story 20.5, lot C). Totaux, « REPRENDRE »
 * (dernière scène laissée, `ui.sceneResume`), puis une ligne par scène : titre, extrait,
 * comptes, date et distribution. Barre « Filtrer et trier » (lot B) : filtrage et tri dans le
 * front sur le listing chargé, plus les ids de la recherche plein texte du serveur ; les totaux
 * et « REPRENDRE » portent toujours sur toute la liste. Lot C : fonctions de la liste des
 * dialogues (`useDialogueBatchActions`) — case de sélection dans la marge de chaque ligne, barre
 * « n SÉLECTIONNÉES », « Exports ▾ », actions du menu Collection, menu d'une scène (clic droit
 * ou « ⋯ »). Invité : ni case, ni barre, ni écriture de collection.
 *
 * Story 20.20 lot C (board `Ambiance`, écran `accueil`) : vue Couvertures par défaut, Liste
 * gardée sur ce poste (`sceneHomeStore.view`). Une carte par scène avec sa couverture
 * (`sceneCover`), mêmes gestes que la ligne ; carte REPRENDRE teintée du lieu. Au téléphone, la
 * reprise reste la ligne. Ambiance Aucune : cartes sans couverture, page sans lavis.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { listCollections } from '../../../api/collections'
import { useToast } from '../../shared'
import { toDocumentId } from '../../../hooks/useBatchUnityExport'
import { useDialogueBatchActions } from '../../../hooks/useDialogueBatchActions'
import { BatchExportSummaryBanner } from '../../unityDialogues/BatchExportSummaryBanner'
import { DialogueBatchDialogs } from '../../unityDialogues/DialogueBatchDialogs'
import { DialogueListContextMenu } from '../../unityDialogues/DialogueListContextMenu'
import { lastInteractionWasKeyboard } from '../../../utils/inputModality'
import { searchUnityDialogues } from '../../../api/dialogueSearch'
import { useSceneHomeStore, type SceneHomeView } from '../../../store/sceneHomeStore'
import { effectiveTheme, useAppearanceStore } from '../../../store/appearanceStore'
import { useGddImageIndex } from '../../../store/gddImageStore'
import { useAmbianceLevel } from '../../../hooks/useSceneAmbiance'
import { useNarrowInlineSize } from '../../../hooks/useNarrowInlineSize'
import { homeWashes, tintAccent, type HomeWashes } from '../../../utils/sceneAmbiance'
import type { AppearanceAmbiance } from '../../../utils/appearance'
import type { GddImageEntry } from '../../../api/gddImages'
import type { UnityDialogueMetadata } from '../../../types/api'
import { compareDialogueListEntries, type DialogueSizeAccessor } from '../../../utils/dialogueListSort'
import { getDialogueDisplayTitle, normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { formatSceneLeftAt, readSceneResume, type SceneResume } from '../../../utils/sceneResume'
import {
  redesignAccent,
  redesignControl,
  redesignFocus,
  redesignFont,
  redesignHairline,
  redesignSpeaker,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { isSameScene } from './sceneRoute'
import { SceneHomeFilterBar, type SceneHomeCollectionActions } from './SceneHomeFilterBar'
import { SceneHomeExportsMenu, SceneHomeSelectionBar } from './SceneHomeSelectionBar'
import {
  filterScenes,
  hasActiveSceneFilters,
  liftVanishedFilters,
  sceneAuthorOptions,
  sceneCharacterOptions,
  sceneHomeShownLabel,
  sceneStateCounts,
} from './sceneHomeFilters'
import {
  sceneCardMeta,
  sceneCast,
  sceneExcerptView,
  sceneHomeSummary,
  sceneMetaParts,
  type SceneCastEntry,
  type SceneMetaTone,
} from './sceneHomeModel'
import { theme } from '../../../theme'
import { GddPortrait } from '../../shared/GddPortrait'
import { SceneCover } from './SceneCover'
import { sceneCover, sceneCoverWantsIndex } from './sceneCoverModel'

export const SCENE_HOME_EMPTY_TITLE = "Aucune scène pour l'instant."
export const SCENE_HOME_EMPTY_TEXT =
  "Une scène réunit un PNJ, un PJ et ce qui doit se passer ; le dialogue s'écrit ensuite, à la main ou avec le modèle."
export const SCENE_HOME_READ_ONLY = 'Lecture seule : la création de scènes demande un compte.'
export const SCENE_HOME_NO_MATCH_TITLE = 'Aucune scène ne correspond.'
export const SCENE_HOME_NO_MATCH_TEXT =
  "Les scènes qui répondent à la recherche et aux filtres s'affichent ici. Retirer un filtre, ou créer une nouvelle scène."

export const SCENE_HOME_COLLECTIONS_QUERY_KEY = ['scene-home', 'collections'] as const
/** Même anti-rebond que la recherche plein texte de la liste des dialogues. */
export const SCENE_HOME_SEARCH_DEBOUNCE_MS = 300
export const SCENE_HOME_SEARCHING = 'Recherche…'
/** Vue Couvertures : trois cartes par rangée, deux sous cette largeur, une au téléphone. */
export const SCENE_HOME_TWO_COLUMNS_BELOW = 1100

/** « Plus longues / plus courtes » : les répliques que montre la ligne. */
const sceneSize: DialogueSizeAccessor = (scene) => scene.reply_count ?? scene.node_count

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
  /** Pied de la barre d'état : « TOUTES LES SCÈNES AFFICHÉES » ou « n SUR N AFFICHÉES » ; `null` sans liste. */
  onShownChange?: (label: string | null) => void
  /** Compte écrivain : cases, barre de sélection, gestes de lot, écriture des collections. */
  canWrite?: boolean
  /** Une scène a été supprimée par son menu : le listing se relit. */
  onScenesChanged?: () => unknown
  /** « Ouvrir » d'une erreur du rapport de validation : la scène, son nœud fautif sélectionné. */
  onOpenSceneAt?: (documentId: string, focusNodeId?: string) => void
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
        color: theme.button.primary.color,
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

const VIEW_LABELS: Array<[SceneHomeView, string]> = [
  ['couvertures', 'COUVERTURES'],
  ['liste', 'LISTE'],
]

/** Groupe « Affichage » du board `Ambiance` (l. 217–220) : COUVERTURES | LISTE. */
function SceneHomeViewToggle({
  view,
  compact,
  onChange,
}: {
  view: SceneHomeView
  compact: boolean
  onChange: (view: SceneHomeView) => void
}) {
  return (
    <div
      role="group"
      aria-label="Affichage"
      data-testid="scene-home-view"
      style={{ display: 'flex', border: `1px solid ${redesignControl.border}`, borderRadius: 6, overflow: 'hidden' }}
    >
      {VIEW_LABELS.map(([value, label], index) => {
        const on = view === value
        return (
          <button
            key={value}
            type="button"
            aria-pressed={on}
            data-testid={`scene-home-view-${value}`}
            onClick={() => onChange(value)}
            style={{
              height: compact ? 44 : 30,
              padding: '0 11px',
              border: 'none',
              borderLeft: index === 0 ? 'none' : `1px solid ${redesignControl.border}`,
              background: on ? redesignSurface.nodeHeader : 'transparent',
              color: on ? redesignText.strong : redesignText.secondary,
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.08em',
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Carte REPRENDRE de la vue Couvertures (board `Ambiance`, l. 225–259) : couverture de la scène à
 * gauche (sauf Aucune), lavis de la teinte du lieu, « REPRENDRE · LIEU », titre, extrait, visages,
 * position et comptes, « Reprendre ↵ ». Un seul bouton : tout le bloc reprend.
 */
function ResumeCard({
  resume,
  scene,
  cover,
  onResume,
}: {
  resume: SceneResume
  scene: UnityDialogueMetadata
  cover: CoverContext
  onResume: () => void
}) {
  const leftAt = formatSceneLeftAt(resume.at)
  const data = sceneCover(scene, { level: cover.level, index: cover.index })
  const washes = cover.washesOf(data.tint)
  // Aucune : écran exact du board `Main`, ni point ni libellé teinté (les lavis sont nuls).
  const tint = washes ? data.tint : null
  const none = data.kind === 'none'
  const excerpt = sceneExcerptView(scene.excerpt)
  const { counts, tallies } = sceneCardMeta(scene)
  const cast = sceneCast(scene)
  const place = scene.place_name?.trim()
  return (
    <button
      type="button"
      data-testid="scene-home-resume"
      data-view="couvertures"
      data-tint={tint ?? undefined}
      onClick={onResume}
      aria-keyshortcuts="Enter"
      style={{
        width: '100%',
        height: 208,
        flex: 'none',
        boxSizing: 'border-box',
        display: 'grid',
        gridTemplateColumns: none ? 'minmax(0, 1fr)' : '370px minmax(0, 1fr)',
        padding: 0,
        border: `1px solid ${redesignHairline.strong}`,
        borderRadius: 10,
        overflow: 'hidden',
        background: washes?.resume ?? redesignSurface.base,
        color: 'inherit',
        fontFamily: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      {!none && <SceneCover cover={data} washes={washes} variant="resume" />}
      <span
        style={{
          padding: `20px 28px 18px ${none ? 28 : 12}px`,
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
          minWidth: 0,
        }}
      >
        <span
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.12em',
            color: tint ? tintAccent(tint) : redesignText.secondary,
            whiteSpace: 'nowrap',
          }}
        >
          {tint && (
            <span
              aria-hidden="true"
              data-testid="scene-home-resume-dot"
              style={{ width: 6, height: 6, flex: 'none', borderRadius: 99, background: tintAccent(tint) }}
            />
          )}
          <span data-testid="scene-home-resume-label" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            REPRENDRE{place ? ` · ${place.toLocaleUpperCase('fr')}` : ''}
          </span>
          <span style={{ flex: 1 }} />
          {leftAt && <span style={{ color: redesignText.label, letterSpacing: '0.06em' }}>{leftAt}</span>}
        </span>
        <span
          style={{
            fontFamily: redesignFont.serif,
            fontSize: '28px',
            lineHeight: 1.1,
            color: redesignText.strong,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {getDialogueDisplayTitle(scene)}
        </span>
        {excerpt && (
          <span
            data-testid="scene-home-resume-excerpt"
            style={{
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              fontStyle: 'italic',
              lineHeight: 1.45,
              ...(excerpt.kind === 'speech'
                ? { fontFamily: redesignFont.serif, fontSize: '16.5px', color: redesignText.row }
                : { fontSize: '13.5px', color: redesignText.secondary }),
            }}
          >
            {excerpt.kind === 'speech' ? `« ${excerpt.text} »` : excerpt.text}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          {cast.length > 0 && <CastFaces cast={cast} size={32} overlap={10} leadColors={cover.level !== 'pleine'} />}
          <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
            <span
              style={{
                fontSize: '13px',
                color: redesignText.row,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {withMonoDigits(resume.position)}
            </span>
            {counts.length + tallies.length > 0 && (
              <span style={{ ...monoMeta, lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                <MetaParts parts={[...counts, ...tallies]} />
              </span>
            )}
          </span>
          <span style={{ flex: 1 }} />
          <span
            aria-hidden="true"
            style={{
              height: 34,
              flex: 'none',
              boxSizing: 'border-box',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 9,
              padding: '0 14px',
              border: `1px solid ${redesignControl.border}`,
              borderRadius: 6,
              color: redesignText.strong,
              fontSize: '13px',
            }}
          >
            Reprendre
            <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', color: redesignText.label }}>↵</span>
          </span>
        </span>
      </span>
    </button>
  )
}

function CastChip({ member }: { member: SceneCastEntry }) {
  const npcColor = member.npcIndex !== null ? NPC_CHIP_COLORS[member.npcIndex] : undefined
  const initials = (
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
  )
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
      {/* Lot B (20.20) : en Pleine, le portrait de la fiche à la place des initiales, même taille. */}
      <GddPortrait entryId={member.entryId} size={20} fallback={initials} testId="scene-home-cast-portrait" />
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

/** Case de 16 px (`control.border`) ; cochée, elle porte aussi un ✓ : jamais la couleur seule. */
function SceneCheckbox({
  checked,
  title,
  compact,
  card,
  onChange,
}: {
  checked: boolean
  title: string
  compact: boolean
  /** Carte de la vue Couvertures : posée sur la couverture, en haut à gauche. */
  card: boolean
  onChange: (checked: boolean) => void
}) {
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  const size = compact ? 44 : 24
  return (
    <label
      data-testid="scene-home-item-check"
      style={{
        position: compact && !card ? 'relative' : 'absolute',
        ...(card ? { left: 9, top: 9, zIndex: 1 } : compact ? {} : { left: -38, top: 20 }),
        width: size,
        height: size,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
      }}
    >
      <input
        type="checkbox"
        data-testid="scene-home-item-checkbox"
        aria-label={`Sélectionner « ${title} »`}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        onFocus={() => setKeyboardFocus(lastInteractionWasKeyboard())}
        onBlur={() => setKeyboardFocus(false)}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', margin: 0, opacity: 0, cursor: 'pointer' }}
      />
      <span
        aria-hidden="true"
        style={{
          width: 16,
          height: 16,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 4,
          border: `1px solid ${checked ? redesignAccent.fill : redesignControl.border}`,
          background: checked ? redesignAccent.fill : card ? redesignSurface.base : 'transparent',
          color: theme.button.primary.color,
          fontSize: '11px',
          lineHeight: 1,
          pointerEvents: 'none',
          ...(keyboardFocus ? { outline: `2px solid ${redesignFocus.ring}`, outlineOffset: 2 } : {}),
        }}
      >
        {checked ? '✓' : ''}
      </span>
    </label>
  )
}

interface SceneMenuRequest {
  scene: UnityDialogueMetadata
  clientX: number
  clientY: number
  /** Ouvert par « ⋯ » ou au clavier : le focus entre dans le menu et revient là à la fermeture. */
  returnFocus: HTMLElement | null
}

/** Ambiance de la vue Couvertures, calculée une fois pour toutes les cartes. */
interface CoverContext {
  level: AppearanceAmbiance
  index: Record<string, GddImageEntry> | null
  washesOf: (tint: ReturnType<typeof sceneCover>['tint']) => HomeWashes | null
}

function MetaParts({ parts }: { parts: ReturnType<typeof sceneMetaParts> }) {
  return (
    <>
      {parts.map((part, index) => (
        <span key={part.text}>
          <span style={{ color: META_COLORS[part.tone], whiteSpace: 'nowrap' }}>{part.text}</span>
          {index < parts.length - 1 && <span style={{ color: redesignText.label }}> · </span>}
        </span>
      ))}
    </>
  )
}

/**
 * Visages d'une carte ou de la carte REPRENDRE (board `Ambiance`, `person`) : portraits qui se
 * chevauchent en Pleine, initiales sur le fond relevé sinon ; le nom et le rôle restent dits.
 */
function CastFaces({
  cast,
  size,
  overlap,
  leadColors = false,
}: {
  cast: SceneCastEntry[]
  size: 30 | 32
  /** Chevauchement d'un portrait ; les initiales se chevauchent de 6 px (board). */
  overlap: number
  /** Carte REPRENDRE réduite : le premier PNJ sur la couleur du locuteur (`t.spk`). */
  leadColors?: boolean
}) {
  return (
    <span data-testid="scene-home-cast" role="group" aria-label="Distribution" style={{ display: 'flex', flex: 'none' }}>
      {cast.map((member, index) => {
        const first = index === 0
        const ring = first
          ? `0 0 0 1px ${redesignHairline.chip}`
          : `0 0 0 2px ${redesignSurface.base}, 0 0 0 3px ${redesignHairline.chip}`
        const lead = leadColors && first && member.npcIndex === 0
        const initials = (
          <span
            aria-hidden="true"
            style={{
              width: size,
              height: size,
              flex: 'none',
              marginLeft: first ? 0 : -6,
              borderRadius: 99,
              background: lead ? redesignSpeaker.first : redesignSurface.nodeHeader,
              color: lead ? redesignSpeaker.on : redesignText.body,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              boxShadow: leadColors ? (first ? 'none' : `0 0 0 2px ${redesignSurface.base}`) : ring,
            }}
          >
            {member.initials}
          </span>
        )
        return (
          <span
            key={`${member.role}:${member.name}`}
            role="img"
            aria-label={`${member.name}, ${member.role === 'pc' ? 'PJ' : 'PNJ'}`}
            title={member.name}
            style={{ display: 'flex', position: 'relative', zIndex: cast.length - index }}
          >
            <GddPortrait
              entryId={member.entryId}
              size={size}
              fallback={initials}
              ariaHidden
              testId="scene-home-cast-portrait"
              style={{ marginLeft: first ? 0 : -overlap, boxShadow: ring }}
            />
          </span>
        )
      })}
    </span>
  )
}

const cardExcerptClamp: CSSProperties = {
  // Étiré à la rangée de 44 px, l'extrait laissait dépasser le haut de sa troisième ligne.
  alignSelf: 'start',
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  fontStyle: 'italic',
  lineHeight: 1.45,
}

/** Corps d'une carte (board `Ambiance`, l. 288–301) : titre, extrait, visages et comptes, méta. */
function SceneCardBody({
  scene,
  title,
  inset,
}: {
  scene: UnityDialogueMetadata
  title: string
  /** Sans couverture (Aucune), case et « ⋯ » se posent sur le corps : il leur laisse la place. */
  inset: { left: number; right: number } | null
}) {
  const excerpt = sceneExcerptView(scene.excerpt)
  const { counts, tallies, modified } = sceneCardMeta(scene)
  const rest = [...tallies, ...modified]
  const cast = sceneCast(scene)
  return (
    <span
      style={{
        padding: inset ? `12px ${inset.right}px 16px ${inset.left}px` : '12px 16px 16px',
        display: 'grid',
        gridTemplateRows: '26px 44px 32px 14px',
        rowGap: 8,
        minWidth: 0,
      }}
    >
      <span
        data-testid="scene-home-title"
        style={{
          fontFamily: redesignFont.serif,
          fontSize: '21px',
          lineHeight: 1.15,
          color: redesignText.strong,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {title}
      </span>
      {excerpt?.kind === 'speech' ? (
        <span
          data-testid="scene-home-excerpt"
          data-kind="speech"
          style={{ ...cardExcerptClamp, fontFamily: redesignFont.serif, fontSize: '15px', color: redesignText.row }}
        >
          « {excerpt.text} »
        </span>
      ) : excerpt?.kind === 'narration' ? (
        <span
          data-testid="scene-home-excerpt"
          data-kind="narration"
          style={{ ...cardExcerptClamp, fontSize: '13px', color: redesignText.secondary }}
        >
          {excerpt.text}
        </span>
      ) : (
        <span />
      )}
      <span style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
        {cast.length > 0 && <CastFaces cast={cast} size={30} overlap={6} />}
        {counts.length > 0 && (
          <span data-testid="scene-home-counts" style={{ ...monoMeta, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden' }}>
            <MetaParts parts={counts} />
          </span>
        )}
      </span>
      <span
        data-testid="scene-home-meta"
        style={{ ...monoMeta, lineHeight: 1.4, color: redesignText.label, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
      >
        <MetaParts parts={rest} />
      </span>
    </span>
  )
}

function SceneRow({
  scene,
  compact,
  onOpen,
  selection,
  menuOpen,
  onOpenMenu,
  onCloseMenu,
  cover,
}: {
  scene: UnityDialogueMetadata
  compact: boolean
  onOpen: () => void
  /** Absent pour l'invité : pas de case. */
  selection?: { checked: boolean; onChange: (checked: boolean) => void }
  menuOpen: boolean
  onOpenMenu: (request: SceneMenuRequest) => void
  onCloseMenu: () => void
  /** Vue Couvertures : une carte au lieu d'une ligne, mêmes gestes. */
  cover?: CoverContext
}) {
  const [hover, setHover] = useState(false)
  const [focusWithin, setFocusWithin] = useState(false)
  const excerpt = sceneExcerptView(scene.excerpt)
  const meta = sceneMetaParts(scene)
  const cast = sceneCast(scene)
  const title = getDialogueDisplayTitle(scene)
  const menuShown = compact || hover || focusWithin || menuOpen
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
        onOpenMenu({ scene, clientX: event.clientX, clientY: event.clientY, returnFocus })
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
                    gridTemplateColumns: `${selection ? '44px ' : ''}minmax(0, 1fr) 44px`,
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
      <button
        type="button"
        data-testid="scene-home-item-menu"
        aria-label={`Actions sur « ${title} »`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onMouseDown={(event) => {
          // Le menu ouvert se ferme au `mousedown` hors de lui : le clic qui suit le rouvrirait.
          if (menuOpen) event.stopPropagation()
        }}
        onClick={(event) => {
          if (menuOpen) {
            onCloseMenu()
            return
          }
          const rect = event.currentTarget.getBoundingClientRect()
          onOpenMenu({ scene, clientX: rect.right - 220, clientY: rect.bottom + 5, returnFocus: event.currentTarget })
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
          border: `1px solid ${menuOpen ? redesignControl.border : 'transparent'}`,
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
    </li>
  )
}

function isInteractive(el: Element): boolean {
  return (
    el.closest(
      'input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="combobox"], [role="button"]',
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
  onShownChange,
  canWrite = false,
  onScenesChanged,
  onOpenSceneAt,
}: SceneHomeProps) {
  const homeRef = useRef<HTMLElement>(null)
  const toast = useToast()
  const queryClient = useQueryClient()
  const filters = useSceneHomeStore((s) => s.filters)
  const sort = useSceneHomeStore((s) => s.sort)
  const setFilters = useSceneHomeStore((s) => s.setFilters)
  const clearFilters = useSceneHomeStore((s) => s.clearFilters)
  const view = useSceneHomeStore((s) => s.view)
  const setView = useSceneHomeStore((s) => s.setView)
  const hasList = Boolean(scenes && scenes.length > 0)
  const couvertures = view === 'couvertures'

  const { level } = useAmbianceLevel()
  const theme = useAppearanceStore((s) => effectiveTheme(s))
  // Index des images : en Pleine seulement (le hook ne demande rien sinon), et s'il y a une fiche.
  const wantsIndex = useMemo(() => couvertures && sceneCoverWantsIndex(scenes ?? []), [couvertures, scenes])
  const imageIndex = useGddImageIndex(wantsIndex)
  const coverContext = useMemo<CoverContext>(() => {
    const cache = new Map<string, HomeWashes>()
    return {
      level,
      index: imageIndex,
      washesOf: (tint) => {
        if (!tint || level === 'aucune') return null
        let washes = cache.get(tint)
        if (!washes) {
          washes = homeWashes(tint, theme, redesignSurface.base)
          cache.set(tint, washes)
        }
        return washes
      },
    }
  }, [level, imageIndex, theme])
  const { ref: gridRef, isNarrow: gridNarrow } = useNarrowInlineSize(SCENE_HOME_TWO_COLUMNS_BELOW)

  const collectionsQuery = useQuery({
    queryKey: SCENE_HOME_COLLECTIONS_QUERY_KEY,
    queryFn: listCollections,
    enabled: hasList,
    retry: false,
  })
  const collections = collectionsQuery.isError ? null : (collectionsQuery.data ?? null)

  const trimmedQuery = filters.query.trim()
  const [debouncedQuery, setDebouncedQuery] = useState(trimmedQuery)
  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedQuery(trimmedQuery), SCENE_HOME_SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(handle)
  }, [trimmedQuery])
  const searchQuery = useQuery({
    queryKey: ['scene-home', 'search', debouncedQuery],
    queryFn: () => searchUnityDialogues(debouncedQuery),
    enabled: hasList && debouncedQuery !== '',
    retry: false,
  })
  // En échec, ou pour une autre requête que celle tapée, le filtre local reste seul juge.
  const searchIds = useMemo(
    () =>
      searchQuery.data && debouncedQuery === trimmedQuery
        ? new Set(searchQuery.data.document_ids.map((id) => normalizeDialogueFilenameKey(id)))
        : null,
    [searchQuery.data, debouncedQuery, trimmedQuery],
  )
  const collectionMembers = useMemo(() => {
    const active = collections?.find((c) => c.id === filters.collectionId)
    return active ? new Set(active.dialogue_ids.map((id) => normalizeDialogueFilenameKey(id))) : null
  }, [collections, filters.collectionId])

  const characters = useMemo(() => (scenes ? sceneCharacterOptions(scenes) : []), [scenes])
  const authors = useMemo(() => (scenes ? sceneAuthorOptions(scenes) : []), [scenes])
  const counts = useMemo(() => sceneStateCounts(scenes ?? []), [scenes])
  const visible = useMemo(
    () =>
      scenes
        ? filterScenes(scenes, filters, { searchIds, collectionMembers }).sort(compareDialogueListEntries(sort, sceneSize))
        : [],
    [scenes, filters, searchIds, collectionMembers, sort],
  )

  // Collection supprimée ailleurs, personnage ou auteur disparu du listing : le filtre est levé.
  const collectionsSettled = collectionsQuery.isSuccess || collectionsQuery.isError
  useEffect(() => {
    if (!scenes) return
    const patch = liftVanishedFilters(useSceneHomeStore.getState().filters, {
      collectionIds: collectionsSettled ? (collections ?? []).map((c) => c.id) : null,
      characters: characters.map((c) => c.value),
      authors: authors.map((a) => a.value),
    })
    if (patch) setFilters(patch)
  }, [scenes, collections, collectionsSettled, characters, authors, setFilters])

  const visibleIds = useMemo(() => visible.map((scene) => toDocumentId(scene.filename)), [visible])
  const listedIds = useMemo(() => (scenes ?? []).map((scene) => toDocumentId(scene.filename)), [scenes])
  const refreshCollections = useCallback(
    () => queryClient.invalidateQueries({ queryKey: SCENE_HOME_COLLECTIONS_QUERY_KEY }),
    [queryClient],
  )
  const liftDeletedCollection = useCallback(
    (collectionId: string) => {
      if (useSceneHomeStore.getState().filters.collectionId === collectionId) setFilters({ collectionId: null })
    },
    [setFilters],
  )
  const openFromReport = useCallback(
    (documentId: string, focusNodeId?: string) => {
      if (onOpenSceneAt) {
        onOpenSceneAt(documentId, focusNodeId)
        return
      }
      const match = scenes?.find((scene) => toDocumentId(scene.filename) === documentId)
      if (match) onOpenScene(match)
    },
    [onOpenSceneAt, onOpenScene, scenes],
  )
  const batchActions = useDialogueBatchActions({
    toast,
    visibleDocumentIds: visibleIds,
    listedDocumentIds: listedIds,
    onOpenFromReport: openFromReport,
    refreshCollections,
    onCollectionDeleted: liftDeletedCollection,
  })
  const collectionActions = useMemo<SceneHomeCollectionActions | undefined>(
    () =>
      canWrite
        ? {
            create: batchActions.createCollection,
            update: batchActions.updateCollection,
            delete: batchActions.deleteCollection,
          }
        : undefined,
    [canWrite, batchActions.createCollection, batchActions.updateCollection, batchActions.deleteCollection],
  )
  const [menu, setMenu] = useState<SceneMenuRequest | null>(null)
  const menuRef = useRef(menu)
  menuRef.current = menu
  const focusFirstScene = useCallback(() => {
    homeRef.current?.querySelector<HTMLElement>('[data-testid="scene-home-item"]')?.focus()
  }, [])
  const closeMenu = useCallback(() => {
    const returnFocus = menuRef.current?.returnFocus
    setMenu(null)
    if (!returnFocus) return
    if (returnFocus.isConnected) returnFocus.focus()
    else focusFirstScene()
  }, [focusFirstScene])
  // Scène supprimée : sa ligne peut disparaître après la fermeture du menu, et le focus avec elle.
  // Le listing relu sans elle rend le focus à la liste plutôt qu'à la page (où ↵ reprendrait une
  // scène) ; le drapeau ne vit que jusqu'à cette relecture.
  const refocusAfterDeleteRef = useRef(false)
  useEffect(() => {
    if (!refocusAfterDeleteRef.current) return
    refocusAfterDeleteRef.current = false
    const el = document.activeElement
    if (el && el !== document.body && el.isConnected) return
    focusFirstScene()
  }, [scenes, focusFirstScene])

  // Recherche serveur en attente : son résultat peut encore ajouter des scènes.
  const searchPending = trimmedQuery !== '' && (debouncedQuery !== trimmedQuery || searchQuery.isFetching)
  const shownLabel = scenes && scenes.length > 0 ? sceneHomeShownLabel(visible.length, scenes.length) : null
  useEffect(() => {
    // Pendant l'attente, le pied garde son compte précédent plutôt qu'un compte trop bas.
    if (searchPending && shownLabel !== null) return
    onShownChange?.(shownLabel)
  }, [onShownChange, shownLabel, searchPending])
  useEffect(() => {
    if (!onShownChange) return
    return () => onShownChange(null)
  }, [onShownChange])
  // Lue après montage : la scène qu'on vient de quitter écrit sa reprise en se démontant.
  const [resume, setResume] = useState<SceneResume | null>(null)
  useEffect(() => {
    setResume(readSceneResume())
  }, [])

  const resumeEntry = resume && scenes ? scenes.find((s) => isSameScene(s.filename, resume.sceneId)) : undefined
  const resumable = resume && resumeEntry && onResumeScene ? resume : null
  // Sous les filtres : dès qu'un filtre agit, les résultats viennent en premier.
  const resumeShown = resumable !== null && !hasActiveSceneFilters(filters)

  // ↵ hors champ et hors bouton : reprendre la dernière scène.
  const resumeRef = useRef<(() => void) | null>(null)
  resumeRef.current = resumeShown && resumable && onResumeScene ? () => onResumeScene(resumable) : null
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.isComposing || event.defaultPrevented) return
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const run = resumeRef.current
      if (!run) return
      if (document.querySelector('[aria-modal="true"], [role="alertdialog"]')) return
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

  const summary = scenes ? sceneHomeSummary(scenes) : null
  const resumeTint =
    couvertures && resumeEntry ? sceneCover(resumeEntry, { level, index: null }).tint : null
  // Lavis de page de la vue Couvertures : la teinte de la scène à reprendre, sinon aucun.
  const homeWash = coverContext.washesOf(resumeTint)?.home

  return (
    <section
      ref={homeRef}
      data-testid="scene-home"
      data-view={view}
      aria-label="Accueil"
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        ...(compact ? { overflowY: 'auto' } : {}),
        ...(homeWash ? { background: homeWash } : {}),
      }}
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
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
            {hasList && <SceneHomeViewToggle view={view} compact={compact} onChange={setView} />}
            {hasList && (
              <SceneHomeExportsMenu
                compact={compact}
                onOpenLogs={canWrite ? () => batchActions.setShowExportLogsPanel(true) : undefined}
                onOpenExportOptions={() => batchActions.batch.setShowOptionsPanel(true)}
                onOpenDownloadOptions={() => batchActions.setShowDownloadOptionsPanel(true)}
              />
            )}
            {onCreateScene ? (
              <NewSceneButton onClick={onCreateScene} creating={creating} />
            ) : (
              <p style={{ ...secondaryText, fontSize: '12.5px' }}>{SCENE_HOME_READ_ONLY}</p>
            )}
          </div>
        </div>
        {createError && <ErrorLine message={createError} />}
        {noticeLine}
      </div>

      {hasList ? (
        <SceneHomeFilterBar
          collections={collections}
          characters={characters}
          authors={authors}
          counts={counts}
          compact={compact}
          collectionActions={collectionActions}
        />
      ) : (
        <div aria-hidden="true" style={{ flex: 'none', borderTop: `1px solid ${redesignHairline.standard}` }} />
      )}
      {canWrite && hasList && batchActions.checkedCount > 0 && (
        <div style={compact ? { flex: 'none', position: 'sticky', top: 0, zIndex: 2 } : { flex: 'none' }}>
          <SceneHomeSelectionBar
            count={batchActions.checkedCount}
            allSelected={batchActions.allVisibleChecked}
            collections={collections}
            busy={batchActions.batchValidation.isValidating || batchActions.batch.isBatchExporting}
            addingToCollection={batchActions.isAddingToCollection}
            compact={compact}
            onToggleSelectAll={batchActions.toggleSelectAll}
            onValidate={batchActions.startValidate}
            onPreview={() => void batchActions.startPreview()}
            onExport={batchActions.startExport}
            onAddToCollection={(collectionId) => void batchActions.addCheckedToCollection(collectionId)}
            onClear={batchActions.clearSelection}
          />
        </div>
      )}
      {batchActions.batch.batchSummary && (
        <BatchExportSummaryBanner
          summary={batchActions.batch.batchSummary}
          isDownloading={batchActions.isBatchDownloading}
          onDismiss={batchActions.batch.dismissSummary}
          onRetryFailed={() => void batchActions.batch.retryFailedExports()}
          onDownloadAll={() => void batchActions.downloadAllExported()}
        />
      )}
      {/* Titre, filtres et sélection restent en place ; REPRENDRE défile avec la liste. Au téléphone,
          ils prendraient la moitié de l'écran : toute la page défile, seule la sélection reste. */}
      <div
        data-testid="scene-home-scroll"
        style={{
          ...(compact ? { flex: 'none' } : { flex: 1, minHeight: 0, overflowY: 'auto' }),
          padding: `0 ${gutter}px`,
        }}
      >
        {resumeShown && resumeEntry && resumable && (
          <div style={{ paddingTop: 20 }}>
            {couvertures && !compact ? (
              <ResumeCard
                resume={resumable}
                scene={resumeEntry}
                cover={coverContext}
                onResume={() => onResumeScene?.(resumable)}
              />
            ) : (
              <ResumeLine
                resume={resumable}
                title={getDialogueDisplayTitle(resumeEntry)}
                onResume={() => onResumeScene?.(resumable)}
                compact={compact}
              />
            )}
          </div>
        )}
        {isLoading && !scenes && <p style={{ ...secondaryText, padding: '20px 0' }}>Chargement des scènes…</p>}
        {loadError && !scenes && (
          <p role="alert" style={{ ...secondaryText, padding: '20px 0' }}>
            Les scènes n'ont pas pu être lues.
          </p>
        )}
        {hasList && visible.length === 0 && searchPending && (
          <p data-testid="scene-home-searching" role="status" style={{ ...secondaryText, padding: '34px 0' }}>
            {SCENE_HOME_SEARCHING}
          </p>
        )}
        {hasList && visible.length === 0 && !searchPending && (
          <div
            data-testid="scene-home-no-match"
            style={{ padding: '34px 0', display: 'flex', flexDirection: 'column', gap: 9, maxWidth: 520 }}
          >
            <span style={{ fontFamily: redesignFont.serif, fontSize: '20px', color: redesignText.strong }}>
              {SCENE_HOME_NO_MATCH_TITLE}
            </span>
            <p style={secondaryText}>{SCENE_HOME_NO_MATCH_TEXT}</p>
            <button
              type="button"
              data-testid="scene-home-clear-filters"
              onClick={clearFilters}
              style={{
                alignSelf: 'flex-start',
                marginTop: 5,
                height: compact ? 44 : 30,
                padding: '0 12px',
                borderRadius: 6,
                border: `1px solid ${redesignControl.border}`,
                background: 'transparent',
                color: redesignText.body,
                fontFamily: 'inherit',
                fontSize: '12.5px',
                cursor: 'pointer',
              }}
            >
              Retirer les filtres
            </button>
          </div>
        )}
        {visible.length > 0 && (
          <div ref={gridRef}>
          <ol
            aria-label="Toutes les scènes"
            data-view={view}
            style={
              couvertures
                ? {
                    listStyle: 'none',
                    margin: 0,
                    padding: '20px 0',
                    display: 'grid',
                    gridTemplateColumns: `repeat(${compact ? 1 : gridNarrow ? 2 : 3}, minmax(0, 1fr))`,
                    gap: 18,
                    alignItems: 'start',
                  }
                : { listStyle: 'none', margin: 0, padding: 0 }
            }
          >
            {visible.map((scene) => {
              const documentId = toDocumentId(scene.filename)
              return (
                <SceneRow
                  key={scene.filename}
                  scene={scene}
                  compact={compact}
                  onOpen={() => onOpenScene(scene)}
                  selection={
                    canWrite
                      ? {
                          checked: batchActions.isChecked(documentId),
                          onChange: (checked) => batchActions.setChecked(documentId, checked),
                        }
                      : undefined
                  }
                  menuOpen={menu?.scene.filename === scene.filename}
                  onOpenMenu={setMenu}
                  onCloseMenu={closeMenu}
                  cover={couvertures ? coverContext : undefined}
                />
              )
            })}
          </ol>
          </div>
        )}
      </div>
      {menu && (
        <DialogueListContextMenu
          key={menu.scene.filename}
          state={{ dialogue: menu.scene, clientX: menu.clientX, clientY: menu.clientY }}
          autoFocusFirstItem={menu.returnFocus !== null}
          onClose={closeMenu}
          onSelect={onOpenScene}
          onValidateSchema={batchActions.validateDocumentSchema}
          onDownload={(scene) => void batchActions.downloadDialogue(scene)}
          onDeleted={
            onScenesChanged
              ? async () => {
                  refocusAfterDeleteRef.current = true
                  await onScenesChanged()
                }
              : undefined
          }
          onDeleteError={(message) => toast(`Suppression impossible : ${message}`, 'error')}
        />
      )}
      <DialogueBatchDialogs actions={batchActions} visibleCount={visible.length} />
    </section>
  )
}
