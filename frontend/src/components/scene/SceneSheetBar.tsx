/**
 * Fiche de scène en tête de la vue Graphe (board `Fiche`, story 20.4).
 *
 * Repliée en une ligne, dépliée d'office pour une scène sans réplique ; elle se corrige sur
 * place et s'enregistre seule avec le dialogue. Sa distribution, ses fiches, ses tons et son
 * profil sont les seuls envoyés aux générations. Le reste est dans « fiche de scène ▾ ».
 * Story 20.10 : la ligne repliée montre la distribution en puces (boards `Main` et `Etats` 05, 07).
 * Story 20.20 lot A (boards `Main` et `Ambiance`) : repliée, c'est le bandeau de la scène — titre
 * serif de 30 px (états, déplier et menu sur sa ligne), puis PNJ · PJ · LIEU · BRIEF. En Ambiance
 * Pleine ou Réduite, puces de 30 px aux initiales de 28 px, point et nom de la teinte sur la puce de
 * lieu, lavis de la teinte en fond ; dépliée, huit pastilles pour choisir la teinte du lieu.
 * En Aucune, l'écran du board `Main` : puces de 26 px, ni teinte ni lavis.
 * Lot B (images), en Pleine seulement : portrait de 28 px à la place des initiales, filigrane du
 * premier PNJ illustré en haut à droite du bandeau (jamais au téléphone). « Image… » à côté de chaque
 * fiche de la distribution et du lieu dans la fiche dépliée : écrivain, quelle que soit l'ambiance.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { useContextStore } from '../../store/contextStore'
import { mentionCatalogs, useSceneCatalogStore } from '../../store/sceneCatalogStore'
import { useSceneSheet } from '../../hooks/useSceneSheet'
import { useSceneReadOnly } from '../../hooks/useSceneReadOnly'
import { useSceneAmbiance } from '../../hooks/useSceneAmbiance'
import { useScenePhone } from './shell/useSceneBinderLayout'
import { gddImageKey } from '../../api/gddImages'
import { useGddImage, useGddImageIndex } from '../../store/gddImageStore'
import { GddPortrait } from '../shared/GddPortrait'
import { GddImageButton } from '../shared/GddImageButton'
import {
  TINT_KEYS,
  TINT_LABELS,
  TINT_NAMES,
  chosenPlaceTint,
  keepsPlaceTint,
  placeTint,
  tintAccent,
  withPlaceTint,
  type TintKey,
} from '../../utils/sceneAmbiance'
import {
  findSpeakerIssues,
  newLinkedEntries,
  removeLinkedEntry,
  sceneRefFor,
  speakerKey,
  type MentionCategory,
  type SceneLinkedEntry,
  type SceneSheet,
} from '../../utils/sceneSheet'
import { PLAYABLE_CHARACTERS, isDialogueGraphNode, isForbiddenNpc } from '../../utils/sceneDramatis'
import { entityInitials } from '../../utils/entityInitials'
import { formatDialogueTitle } from '../../utils/formatDialogueTitle'
import { FuzzyPickerInput } from '../shared/FuzzyPickerInput'
import {
  redesignAccent,
  redesignAmbiance,
  redesignFont,
  redesignHairline,
  redesignPalette,
  redesignRadius,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { tokenVarName } from '../../theme/publishTokens'
import { speakerColor } from './script/scriptModel'
import { pastilleColors } from './script/scriptMarginModel'
import { SceneBriefField } from './SceneBriefField'
import { SceneContextLine } from './SceneContextLine'
import { SceneEntryPreview, type ScenePreviewTarget } from './SceneEntryPreview'
import { SceneProfileField } from './SceneProfileField'
import { SceneSheetMenu } from './SceneSheetMenu'
import { SceneTitleField } from './SceneTitleField'
import { SceneToneChips } from './SceneToneChips'
import {
  SCENE_CATEGORY_LABELS,
  buttonStyle,
  chipStyle,
  fieldStyle,
  initialsStyle,
  monoLabel,
  rowLabel,
  rowStyle,
} from './sceneStyles'

const ellipsis: CSSProperties = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  minWidth: 0,
}

const CURLY_APOSTROPHE = /[\u2018\u2019]/g

/** Deux graphies souvent identiques à l'œil : dire ce qui les sépare. */
function spellingDifference(other: string, target: string): string | null {
  if (other.replace(CURLY_APOSTROPHE, "'") !== target.replace(CURLY_APOSTROPHE, "'")) return null
  return target.includes('\u2019')
    ? 'apostrophe droite au lieu de l’apostrophe typographique'
    : 'apostrophe typographique au lieu de l’apostrophe droite'
}

function Initials({ name }: { name: string }) {
  return (
    <span aria-hidden="true" style={initialsStyle}>
      {entityInitials(name)}
    </span>
  )
}

/** Couleur du Script pour les deux premiers PNJ ; au-delà, le gris des libellés manquerait de contraste. */
function chipColor(name: string, npcs: SceneSheet['npcs']): string | null {
  const color = speakerColor(name, npcs)
  return color === redesignText.label ? null : color
}

/**
 * Puce de distribution du bandeau : rond aux initiales sur la couleur du locuteur (celle du Script ;
 * le PJ sur fond relevé), nom, rôle en mono. Board `Main` (Ambiance Aucune) : capsule de 26 px, rond
 * de 18 px ; board `Ambiance` (Pleine, Réduite) : capsule de 30 px, pastille de 28 px.
 */
function DistributionChip({
  name,
  entryId,
  role,
  color,
  large,
}: {
  name: string
  entryId: string | null
  role: 'PNJ' | 'PJ'
  color: string | null
  large: boolean
}) {
  const pastille = pastilleColors(color)
  const initials = (
    <span
      aria-hidden="true"
      style={{
        width: large ? 28 : 18,
        height: large ? 28 : 18,
        flex: 'none',
        borderRadius: redesignRadius.chip,
        background: pastille.background,
        color: pastille.color,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: redesignFont.mono,
        fontSize: '10px',
      }}
    >
      {entityInitials(name)}
    </span>
  )
  return (
    <span
      data-testid="scene-sheet-chip"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        height: large ? 30 : 26,
        boxSizing: 'border-box',
        padding: large ? '0 10px 0 1px' : '0 10px 0 4px',
        borderRadius: redesignRadius.chip,
        border: `1px solid ${redesignPalette.border}`,
        flex: '0 1 auto',
        minWidth: 0,
      }}
    >
      {large ? <GddPortrait entryId={entryId} size={28} fallback={initials} testId="scene-sheet-portrait" /> : initials}
      <span
        style={{
          fontSize: '12.5px',
          color: redesignText.body,
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {name}
      </span>
      <span
        style={{
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.08em',
          color: redesignText.label,
          flex: 'none',
        }}
      >
        {role}
      </span>
    </span>
  )
}

const chipMono = (spacing: string): CSSProperties => ({
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: spacing,
  color: redesignText.label,
  flex: 'none',
})

/**
 * Puce de lieu du bandeau : « LIEU », nom ; teintée, point et nom de la teinte (board `Ambiance`).
 * Sans lieu (R22-A3), point pointillé et « à préciser ». Lieu déduit par le serveur : « DÉDUIT ».
 */
function PlaceChip({
  name,
  entryId,
  tint,
  large,
  inferred,
}: {
  name: string | null
  entryId: string | null
  tint: TintKey | null
  large: boolean
  inferred: boolean
}) {
  // Lot B : un lieu illustré montre son portrait de 28 px à la place du point (Pleine).
  const portrait = useGddImage(large ? entryId : null, 'portrait')
  const dot =
    tint || name === null ? (
      <span
        aria-hidden="true"
        data-testid="scene-sheet-place-dot"
        style={{
          width: 6,
          height: 6,
          flex: 'none',
          boxSizing: 'border-box',
          borderRadius: redesignRadius.chip,
          ...(tint
            ? { background: tintAccent(tint) }
            : { background: 'transparent', border: `1px dashed ${redesignAmbiance.dashed}` }),
        }}
      />
    ) : null
  return (
    <span
      data-testid="scene-sheet-place-chip"
      data-tint={tint ?? undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        height: large ? 30 : 26,
        boxSizing: 'border-box',
        padding: portrait ? '0 10px 0 1px' : '0 10px',
        borderRadius: redesignRadius.chip,
        border: `1px solid ${redesignPalette.border}`,
        flex: '0 1 auto',
        minWidth: 0,
      }}
    >
      {portrait ? <GddPortrait entryId={entryId} size={28} fallback={dot} testId="scene-sheet-place-portrait" /> : dot}
      <span style={chipMono('0.08em')}>LIEU</span>
      {name === null ? (
        <span style={{ ...ellipsis, fontSize: '12.5px', color: redesignText.muted }}>à préciser</span>
      ) : (
        <span style={{ ...ellipsis, fontSize: '12.5px', color: redesignText.body }}>{name}</span>
      )}
      {tint ? <span style={chipMono('0.06em')}>{TINT_NAMES[tint]}</span> : null}
      {inferred && name !== null ? <PlaceInferredMark /> : null}
    </span>
  )
}

/** Marque d'un lieu déduit : il s'efface dès que l'auteur choisit un lieu dans la fiche. */
function PlaceInferredMark() {
  return (
    <span
      data-testid="scene-sheet-place-inferred"
      title="Lieu déduit du début de la scène ; choisir un lieu dans la fiche le remplace."
      style={{ ...chipMono('0.08em'), color: redesignAccent.text }}
    >
      DÉDUIT
    </span>
  )
}

/**
 * Teinte du lieu (story 20.20, R22-A6) : huit pastilles en radiogroupe sous le lieu. La teinte
 * affichée est cochée, choisie ou tirée du nom ; un clic l'écrit dans la fiche (`place.tint`).
 */
function PlaceTintPicker({
  place,
  onPick,
}: {
  place: NonNullable<SceneSheet['place']>
  onPick: (tint: TintKey) => void
}) {
  const shown = placeTint(place)
  const chosen = chosenPlaceTint(place)
  const phone = useScenePhone()
  const size = phone ? 44 : 28
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (step === 0) return
    event.preventDefault()
    const from = TINT_KEYS.indexOf(shown ?? TINT_KEYS[0])
    const next = TINT_KEYS[(from + step + TINT_KEYS.length) % TINT_KEYS.length]
    onPick(next)
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-tint="${next}"]`)?.focus()
  }
  return (
    <div style={rowStyle}>
      <span id="scene-sheet-tint-label" style={rowLabel}>
        Teinte
      </span>
      <div
        role="radiogroup"
        aria-labelledby="scene-sheet-tint-label"
        data-testid="scene-sheet-tints"
        onKeyDown={onKeyDown}
        style={{ display: 'inline-flex', alignItems: 'center', gap: phone ? 0 : 5 }}
      >
        {TINT_KEYS.map((tint) => {
          const on = tint === shown
          return (
            <button
              key={tint}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={TINT_LABELS[tint]}
              title={TINT_LABELS[tint]}
              data-tint={tint}
              tabIndex={on ? 0 : -1}
              onClick={() => onPick(tint)}
              style={{
                width: size,
                height: size,
                padding: 0,
                border: 'none',
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flex: 'none',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: redesignRadius.chip,
                  background: tintAccent(tint),
                  boxShadow: on ? `0 0 0 2px ${redesignSurface.base}, 0 0 0 3.5px ${redesignAccent.base}` : 'none',
                }}
              />
            </button>
          )
        })}
      </div>
      <span data-testid="scene-sheet-tint-state" style={monoLabel}>
        {shown ? `${TINT_NAMES[shown]}${chosen ? '' : ' · TIRÉE DU NOM DU LIEU'}` : ''}
      </span>
    </div>
  )
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      style={{
        border: 'none',
        background: 'transparent',
        color: redesignText.label,
        cursor: 'pointer',
        padding: '0 2px',
        fontSize: '14px',
        lineHeight: 1,
      }}
    >
      ×
    </button>
  )
}

/** Marge latérale du bandeau replié (board `Ambiance` : padding 18/40/14) et écart titre ↔ commandes. */
const SHEET_BAND_PADDING_X = 40
const TITLE_ROW_GAP = 20

/** Largeur d'un élément, suivie par `ResizeObserver` ; `null` tant qu'il n'est pas mesuré. */
function useElementWidth(element: HTMLElement | null): number | null {
  const [width, setWidth] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (!element) {
      setWidth(null)
      return
    }
    const measure = () => setWidth(element.getBoundingClientRect().width)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return width
}

export function SceneSheetBar() {
  const documentId = useGraphStore((state) => state.documentId)
  const isLoading = useGraphStore((state) => state.isLoading)
  if (!documentId || isLoading) return null
  // Remontée par dialogue : repli et saisies en cours ne suivent pas.
  return <SceneSheetPanel key={documentId} documentId={documentId} />
}

function SceneSheetPanel({ documentId }: { documentId: string }) {
  const { sheet, isDeduced } = useSceneSheet()
  const nodes = useGraphStore((state) => state.nodes)
  const documentTitle = useGraphStore((state) => state.document?.title)
  const readOnly = useSceneReadOnly()
  // Sans réplique, la fiche est dépliée tant que l'auteur n'en décide pas autrement.
  const isNewScene = !(nodes ?? []).some(isDialogueGraphNode)
  const [chosen, setChosen] = useState<boolean | null>(null)
  const expanded = chosen ?? isNewScene

  const gddDataRevision = useContextStore((state) => state.gddDataRevision)
  const loadCatalog = useSceneCatalogStore((state) => state.load)
  useEffect(() => {
    void loadCatalog(gddDataRevision ?? 0)
  }, [gddDataRevision, loadCatalog])

  const issues = useMemo(() => findSpeakerIssues(nodes ?? [], sheet), [nodes, sheet])
  const issueCount = issues.spellings.length + (issues.emptyNodeIds.length > 0 ? 1 : 0)

  const title =
    typeof documentTitle === 'string' && documentTitle.trim()
      ? documentTitle
      : formatDialogueTitle(documentId)
  const brief = sheet.brief.trim()

  const ambiance = useSceneAmbiance()
  const large = ambiance.shown
  const phone = useScenePhone()
  const placeName = sheet.place?.name.trim() ? sheet.place.name : null
  // Filigrane du bandeau (lot B) : celui du premier PNJ illustré ; Pleine seulement, jamais au téléphone.
  const imageIndex = useGddImageIndex(sheet.npcs.some((npc) => gddImageKey(npc.entryId) !== null))
  const filigraneEntryId =
    !expanded && !phone && imageIndex
      ? (sheet.npcs.find((npc) => {
          const key = gddImageKey(npc.entryId)
          return key !== null && imageIndex[key] !== undefined
        })?.entryId ?? null)
      : null
  const filigrane = useGddImage(filigraneEntryId, 'filigrane')
  // Le filigrane s'arrête avant les commandes de la ligne de titre : posées sur l'image, elles
  // tombaient sous 4,5:1 (mesuré en 20.20 lot C : 2,1:1 en Nuit, 4,4:1 en Papier). Seul le titre,
  // gros texte (3:1), peut encore le croiser, comme sur le board.
  const [titleControls, setTitleControls] = useState<HTMLDivElement | null>(null)
  const controlsWidth = useElementWidth(filigrane ? titleControls : null)

  const newSceneLabel = isNewScene ? (
    <span style={{ ...monoLabel, whiteSpace: 'normal' }}>
      Nouvelle scène{readOnly ? '' : ' · chaque champ s’écrit sur place'}
    </span>
  ) : null

  const states = (
    <>
      {!expanded ? newSceneLabel : null}
      {isDeduced ? <span style={{ ...monoLabel, color: redesignAccent.text }}>Déduite — vérifier</span> : null}
      {readOnly ? <span style={monoLabel}>Lecture seule</span> : null}
      {!expanded && issueCount > 0 ? (
        <span style={{ ...monoLabel, color: redesignAccent.text }}>{issueCount} à vérifier</span>
      ) : null}
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setChosen(!expanded)}
        style={{ ...buttonStyle, border: 'none', padding: 0 }}
      >
        {expanded ? 'replier la fiche ▴' : 'déplier la fiche ▾'}
      </button>
      <SceneSheetMenu documentId={documentId} title={title} readOnly={readOnly} />
    </>
  )

  return (
    <section
      data-testid="scene-sheet"
      data-ambiance-tint={ambiance.tint ?? undefined}
      aria-label="Fiche de scène"
      style={{
        flexShrink: 0,
        maxHeight: expanded ? (isNewScene ? '70%' : '55%') : undefined,
        overflowY: expanded ? 'auto' : undefined,
        padding: expanded
          ? `${redesignSpacing.md}px ${redesignSpacing.lg}px`
          : phone
            ? '14px 14px 9px'
            : `18px ${SHEET_BAND_PADDING_X}px 14px`,
        ...(!expanded && {
          display: 'flex',
          flexDirection: 'column',
          gap: redesignSpacing.sm,
          position: 'relative',
          overflow: 'hidden',
        }),
        borderBottom: `1px solid ${redesignHairline.standard}`,
        // Lavis de la teinte du lieu (story 20.20) : un fond, jamais une couleur de texte.
        background: ambiance.washes?.hero ?? redesignSurface.base,
        // Sur ce lavis, `text.label` et `text.muted` passent sous 4,5:1 (Nuit 0,16, Papier 0,12) :
        // tant qu'il est posé, tous les libellés de la fiche prennent `text.secondary`.
        ...(ambiance.washes && {
          [tokenVarName('text', 'label')]: redesignText.secondary,
          [tokenVarName('text', 'muted')]: redesignText.secondary,
        }),
        color: redesignText.body,
        minWidth: 0,
      }}
    >
      {expanded ? (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              columnGap: redesignSpacing.md,
              rowGap: redesignSpacing.xs,
              minWidth: 0,
            }}
          >
            <span style={monoLabel}>Fiche de scène</span>
            {newSceneLabel}
            <span style={{ flex: 1 }} />
            {states}
          </div>
          <SceneSheetFields
            sheet={sheet}
            title={title}
            readOnly={readOnly}
            spellings={issues.spellings}
            emptyNodeIds={issues.emptyNodeIds}
            tintPicker={ambiance.shown && !readOnly}
            imageButtons={!readOnly}
          />
        </>
      ) : (
        <>
          {filigrane && controlsWidth !== null ? (
            <img
              src={filigrane}
              alt=""
              width={260}
              height={56}
              decoding="async"
              data-testid="scene-sheet-filigrane"
              style={{
                position: 'absolute',
                right: SHEET_BAND_PADDING_X + controlsWidth + TITLE_ROW_GAP,
                top: 0,
                width: 260,
                height: 56,
                objectFit: 'cover',
                display: 'block',
                pointerEvents: 'none',
              }}
            />
          ) : null}
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'baseline',
              flexWrap: phone ? 'wrap' : 'nowrap',
              columnGap: TITLE_ROW_GAP,
              rowGap: redesignSpacing.xs,
              minWidth: 0,
            }}
          >
            <h1
              data-testid="scene-sheet-title"
              style={{
                ...ellipsis,
                flex: '1 1 auto',
                margin: 0,
                fontFamily: redesignFont.serif,
                fontWeight: 400,
                fontSize: phone ? '22px' : '30px',
                lineHeight: 1.12,
                color: redesignText.strong,
              }}
            >
              {title}
            </h1>
            <div
              ref={setTitleControls}
              data-testid="scene-sheet-title-controls"
              style={{ display: 'flex', alignItems: 'baseline', gap: redesignSpacing.md, flex: 'none' }}
            >
              {states}
            </div>
          </div>
          <div
            data-testid="scene-sheet-summary"
            style={{
              position: 'relative',
              minWidth: 0,
              display: 'flex',
              alignItems: 'center',
              gap: redesignSpacing.sm,
              fontSize: '12.5px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
            }}
          >
            <span
              role="group"
              aria-label="Distribution"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: redesignSpacing.sm,
                flex: '0 1 auto',
                minWidth: 0,
                overflow: 'hidden',
              }}
            >
              {sheet.npcs.map((npc, index) => (
                <DistributionChip
                  key={`${index}:${npc.name}`}
                  name={npc.name}
                  entryId={npc.entryId}
                  role="PNJ"
                  color={chipColor(npc.name, sheet.npcs)}
                  large={large}
                />
              ))}
              {sheet.npcs.length === 0 ? <span>PNJ à préciser</span> : null}
              {sheet.pc?.name ? (
                <DistributionChip name={sheet.pc.name} entryId={sheet.pc.entryId} role="PJ" color={null} large={large} />
              ) : (
                <span>PJ à préciser</span>
              )}
            </span>
            {placeName || large ? (
              <PlaceChip
                name={placeName}
                entryId={sheet.place?.entryId ?? null}
                tint={ambiance.tint}
                large={large}
                inferred={sheet.place?.inferred === true}
              />
            ) : (
              <span style={{ ...ellipsis, flex: '0 1 auto', color: redesignText.secondary }}>lieu à préciser</span>
            )}
            <span
              aria-hidden="true"
              style={{ width: 1, height: 16, flex: 'none', background: redesignHairline.strong }}
            />
            <span style={chipMono('0.1em')}>BRIEF</span>
            <span style={{ ...ellipsis, flex: '1 1 0', color: brief ? redesignText.secondary : redesignText.muted }}>
              {brief || 'sans brief'}
            </span>
          </div>
        </>
      )}
    </section>
  )
}

function SceneSheetFields({
  sheet,
  title,
  readOnly,
  spellings,
  emptyNodeIds,
  tintPicker,
  imageButtons,
}: {
  sheet: SceneSheet
  title: string
  readOnly: boolean
  spellings: ReturnType<typeof findSpeakerIssues>['spellings']
  emptyNodeIds: string[]
  /** Ambiance Pleine ou Réduite, écrivain : les huit teintes du lieu (story 20.20). */
  tintPicker: boolean
  /** Écrivain, toute ambiance : « Image… » des fiches de la distribution et du lieu (lot B). */
  imageButtons: boolean
}) {
  const updateScene = useGraphStore((state) => state.updateScene)
  const rewriteSpeakers = useGraphStore((state) => state.rewriteSpeakers)
  const characters = useSceneCatalogStore((state) => state.characters)
  const places = useSceneCatalogStore((state) => state.places)
  const catalogItems = useSceneCatalogStore((state) => state.items)
  const catalogSpecies = useSceneCatalogStore((state) => state.species)
  const catalogCommunities = useSceneCatalogStore((state) => state.communities)
  const catalogs = mentionCatalogs({
    characters,
    places,
    items: catalogItems,
    species: catalogSpecies,
    communities: catalogCommunities,
  })

  const [preview, setPreview] = useState<ScenePreviewTarget | null>(null)
  const closePreview = useCallback(() => setPreview(null), [])
  const showPreview = useCallback(
    (target: ScenePreviewTarget) =>
      setPreview((current) => (current?.anchor === target.anchor ? null : target)),
    [],
  )
  const hasSheet = (entry: SceneLinkedEntry) =>
    catalogs[entry.category as MentionCategory]?.some(
      (item) => speakerKey(item.name) === speakerKey(entry.name),
    ) ?? false

  const selections = useContextStore((state) => state.selections)
  const items = useContextStore((state) => state.items)
  const species = useContextStore((state) => state.species)
  const communities = useContextStore((state) => state.communities)
  const checked = useMemo(
    () =>
      newLinkedEntries(
        selections,
        { characters, locations: places, items, species, communities },
        sheet,
      ),
    [selections, characters, places, items, species, communities, sheet],
  )

  const [addingCharacter, setAddingCharacter] = useState(false)
  const [characterDraft, setCharacterDraft] = useState('')

  const npcKeys = new Set(sheet.npcs.map((npc) => speakerKey(npc.name)))
  const pcKey = speakerKey(sheet.pc?.name)

  const characterOptions = characters
    .filter(
      (item) =>
        !isForbiddenNpc(item.name) &&
        !npcKeys.has(speakerKey(item.name)) &&
        speakerKey(item.name) !== pcKey,
    )
    .map((item) => ({ id: item.name, label: item.name }))
  const placeOptions = places.map((item) => ({ id: item.name, label: item.name }))
  const playerOptions = PLAYABLE_CHARACTERS.filter((name) => !npcKeys.has(speakerKey(name)))
  const currentPlayer =
    playerOptions.find((name) => speakerKey(name) === pcKey) ?? sheet.pc?.name ?? ''

  const addNpc = (raw: string) => {
    const ref = sceneRefFor(raw.trim(), characters)
    const key = speakerKey(ref.name)
    if (!key || isForbiddenNpc(ref.name) || npcKeys.has(key) || key === pcKey) return
    updateScene((current) => ({ ...current, npcs: [...current.npcs, ref] }))
    setCharacterDraft('')
    setAddingCharacter(false)
  }

  const submitCharacter = (event: FormEvent) => {
    event.preventDefault()
    addNpc(characterDraft)
  }

  const setPlace = (value: string) => {
    const match = places.find((item) => speakerKey(item.name) === speakerKey(value))
    const pageId = match?.data?.notion_page_id
    // Nom du GDD quand il correspond ; une espace en bordure garde la saisie, pour
    // pouvoir taper un nom plus long.
    const name = match && value === value.trim() ? match.name : value
    // La teinte choisie (story 20.20) suit le lieu pendant la frappe ; un autre lieu ou un lieu
    // effacé la perd.
    updateScene((current) => ({
      ...current,
      place: value.trim()
        ? {
            name,
            entryId: typeof pageId === 'string' ? pageId : null,
            ...(current.place?.tint !== undefined &&
              keepsPlaceTint(current.place.name, value) && { tint: current.place.tint }),
          }
        : null,
    }))
  }

  const removeLinked = (entry: SceneLinkedEntry) => {
    updateScene((current) => removeLinkedEntry(current, entry.category, entry.name))
  }

  const replies = (count: number) => `${count} réplique${count > 1 ? 's' : ''}`

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: redesignSpacing.md }}>
      <SceneTitleField title={title} readOnly={readOnly} />

      <div role="group" aria-label="Distribution" style={rowStyle}>
        {sheet.npcs.map((npc) => (
          <span key={npc.name} style={{ ...chipStyle, paddingLeft: 4 }}>
            <Initials name={npc.name} />
            {npc.name}
            <span style={monoLabel}>PNJ</span>
            {imageButtons && npc.entryId ? <GddImageButton entryId={npc.entryId} name={npc.name} /> : null}
            {!readOnly ? (
              <RemoveButton
                label={`Retirer le PNJ ${npc.name}`}
                onClick={() =>
                  updateScene((current) => ({
                    ...current,
                    npcs: current.npcs.filter((item) => item.name !== npc.name),
                  }))
                }
              />
            ) : null}
          </span>
        ))}
        {sheet.npcs.length === 0 ? (
          <span style={{ fontSize: '12.5px', color: redesignText.muted }}>PNJ à préciser</span>
        ) : null}
        <span style={{ fontSize: '12.5px', color: redesignText.muted }}>face à</span>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <span style={monoLabel}>PJ</span>
          <select
            aria-label="PJ"
            value={currentPlayer}
            disabled={readOnly}
            onChange={(event) => {
              const name = event.target.value
              updateScene((current) => ({
                ...current,
                pc: name ? sceneRefFor(name, characters) : null,
              }))
            }}
            style={{ ...fieldStyle, height: 28, borderRadius: redesignRadius.chip, padding: '0 9px' }}
          >
            <option value="">à préciser</option>
            {currentPlayer && !playerOptions.some((name) => name === currentPlayer) ? (
              <option value={currentPlayer}>{currentPlayer}</option>
            ) : null}
            {playerOptions.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {imageButtons && sheet.pc?.entryId ? <GddImageButton entryId={sheet.pc.entryId} name={sheet.pc.name} /> : null}
        <span
          aria-hidden="true"
          style={{ width: 1, height: 16, margin: '0 5px', background: redesignHairline.strong }}
        />
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: redesignSpacing.sm }}>
          <span style={monoLabel}>Lieu</span>
          <div style={{ width: 236 }}>
            <FuzzyPickerInput
              data-testid="scene-sheet-place"
              value={sheet.place?.name ?? ''}
              onChange={setPlace}
              options={placeOptions}
              disabled={readOnly}
              placeholder="Où se passe la scène ?"
            />
          </div>
          {sheet.place?.inferred && sheet.place.name.trim() ? <PlaceInferredMark /> : null}
        </label>
        {imageButtons && sheet.place?.entryId ? (
          <GddImageButton entryId={sheet.place.entryId} name={sheet.place.name} />
        ) : null}
        {!readOnly && !addingCharacter ? (
          <button type="button" onClick={() => setAddingCharacter(true)} style={buttonStyle}>
            + Personnage
          </button>
        ) : null}
        {!readOnly && addingCharacter ? (
          <form onSubmit={submitCharacter} style={{ display: 'inline-flex', gap: redesignSpacing.xs }}>
            <div style={{ width: 220 }}>
              <FuzzyPickerInput
                data-testid="scene-sheet-add-character"
                value={characterDraft}
                onChange={setCharacterDraft}
                onSelect={addNpc}
                options={characterOptions}
                placeholder="Nom du PNJ"
              />
            </div>
            <button type="submit" style={buttonStyle}>
              Ajouter
            </button>
            <button
              type="button"
              onClick={() => {
                setCharacterDraft('')
                setAddingCharacter(false)
              }}
              style={buttonStyle}
            >
              Annuler
            </button>
          </form>
        ) : null}
      </div>

      {tintPicker && sheet.place?.name.trim() ? (
        <PlaceTintPicker
          place={sheet.place}
          onPick={(tint) => updateScene((current) => withPlaceTint(current, tint))}
        />
      ) : null}

      <SceneBriefField sheet={sheet} readOnly={readOnly} onPreview={showPreview} />

      <div style={rowStyle}>
        <span style={rowLabel}>Ton</span>
        <SceneToneChips sheet={sheet} readOnly={readOnly} />
      </div>

      <SceneProfileField sheet={sheet} readOnly={readOnly} />

      {spellings.length > 0 || emptyNodeIds.length > 0 ? (
        <div
          role="group"
          aria-label="Locuteurs à vérifier"
          style={{ display: 'flex', flexDirection: 'column', gap: redesignSpacing.xs }}
        >
          <span style={monoLabel}>Locuteurs à vérifier</span>
          {spellings.map((issue) => (
            <div key={issue.target} style={{ ...rowStyle, fontSize: '12.5px' }}>
              <span>
                « {issue.others.join(' », « ')} » ({replies(issue.nodeIds.length)}) — autre graphie de «{' '}
                {issue.target} »
                {spellingDifference(issue.others[0], issue.target) ? (
                  <span style={{ color: redesignText.muted }}>
                    {' '}
                    : {spellingDifference(issue.others[0], issue.target)}
                  </span>
                ) : null}
              </span>
              {!readOnly ? (
                <button
                  type="button"
                  onClick={() => rewriteSpeakers(issue.nodeIds, issue.target)}
                  style={buttonStyle}
                >
                  Écrire « {issue.target} »
                </button>
              ) : null}
            </div>
          ))}
          {emptyNodeIds.length > 0 ? (
            <div style={{ ...rowStyle, fontSize: '12.5px' }}>
              <span>{replies(emptyNodeIds.length)} sans locuteur</span>
              {!readOnly && sheet.npcs[0] ? (
                <button
                  type="button"
                  onClick={() => rewriteSpeakers(emptyNodeIds, sheet.npcs[0].name)}
                  style={buttonStyle}
                >
                  Attribuer à {sheet.npcs[0].name}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <div
        role="group"
        aria-label="Fiches liées"
        style={{ ...rowStyle, paddingTop: redesignSpacing.sm, borderTop: `1px solid ${redesignHairline.standard}` }}
      >
        <span style={monoLabel}>Fiches liées</span>
        {sheet.linkedEntries.map((entry) => (
          <span key={`${entry.category}:${entry.name}`} style={chipStyle}>
            {hasSheet(entry) ? (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`Aperçu de ${entry.name}`}
                onClick={(event) =>
                  showPreview({
                    category: entry.category as MentionCategory,
                    name: entry.name,
                    anchor: event.currentTarget,
                  })
                }
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  font: 'inherit',
                  color: 'inherit',
                  cursor: 'pointer',
                  textDecoration: 'underline dotted',
                  textUnderlineOffset: 3,
                }}
              >
                {entry.name}
              </button>
            ) : (
              entry.name
            )}
            <span style={monoLabel}>
              {SCENE_CATEGORY_LABELS[entry.category] ?? entry.category}
              {entry.mode === 'excerpt' ? ' · extrait' : ''}
            </span>
            {!readOnly ? (
              <RemoveButton
                label={`Retirer la fiche ${entry.name}`}
                onClick={() => removeLinked(entry)}
              />
            ) : null}
          </span>
        ))}
        {sheet.linkedEntries.length === 0 ? (
          <span style={{ fontSize: '12.5px', color: redesignText.muted }}>
            Aucune fiche ajoutée. Celles du PNJ, du PJ et du lieu partent avec la scène ; le
            serveur peut joindre un figurant.
          </span>
        ) : null}
        {!readOnly ? (
          <button
            type="button"
            disabled={checked.length === 0}
            title={
              checked.length === 0
                ? 'Aucune fiche cochée dans la colonne Contexte GDD qui manque à la scène.'
                : undefined
            }
            onClick={() =>
              updateScene((current) => ({
                ...current,
                linkedEntries: [...current.linkedEntries, ...checked],
              }))
            }
            style={{
              ...buttonStyle,
              cursor: checked.length === 0 ? 'default' : 'pointer',
              opacity: checked.length === 0 ? 0.55 : 1,
            }}
          >
            Reprendre les fiches cochées{checked.length > 0 ? ` (${checked.length})` : ''}
          </button>
        ) : null}
      </div>

      <SceneContextLine />

      {preview ? <SceneEntryPreview target={preview} onClose={closePreview} /> : null}
    </div>
  )
}
