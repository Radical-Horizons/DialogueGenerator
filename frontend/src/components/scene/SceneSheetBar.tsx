/**
 * Fiche de scène en tête de la vue Graphe (board `Fiche`, story 20.4).
 *
 * Repliée en une ligne, dépliée d'office pour une scène sans réplique ; elle se corrige sur
 * place et s'enregistre seule avec le dialogue. Sa distribution, ses fiches, ses tons et son
 * profil sont les seuls envoyés aux générations. Le reste est dans « fiche de scène ▾ ».
 * Story 20.10 : la ligne repliée montre la distribution en puces (boards `Main` et `Etats` 05, 07).
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { useContextStore } from '../../store/contextStore'
import { mentionCatalogs, useSceneCatalogStore } from '../../store/sceneCatalogStore'
import { useSceneSheet } from '../../hooks/useSceneSheet'
import { useSceneReadOnly } from '../../hooks/useSceneReadOnly'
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
  redesignFont,
  redesignHairline,
  redesignPalette,
  redesignRadius,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { speakerColor } from './script/scriptModel'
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
 * Puce de distribution de la ligne repliée : rond de 18 px aux initiales sur la couleur du
 * locuteur (celle du Script ; le PJ sur fond relevé), nom, rôle en mono, capsule de 26 px.
 */
function DistributionChip({ name, role, color }: { name: string; role: 'PNJ' | 'PJ'; color: string | null }) {
  return (
    <span
      data-testid="scene-sheet-chip"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        height: 26,
        boxSizing: 'border-box',
        padding: '0 10px 0 4px',
        borderRadius: redesignRadius.chip,
        border: `1px solid ${redesignPalette.border}`,
        flex: '0 1 auto',
        minWidth: 0,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 18,
          height: 18,
          flex: 'none',
          borderRadius: redesignRadius.chip,
          background: color ?? redesignSurface.nodeHeader,
          color: color ? redesignSurface.canvas : redesignText.body,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontFamily: redesignFont.mono,
          fontSize: '10px',
        }}
      >
        {entityInitials(name)}
      </span>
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

  return (
    <section
      data-testid="scene-sheet"
      aria-label="Fiche de scène"
      style={{
        flexShrink: 0,
        maxHeight: expanded ? (isNewScene ? '70%' : '55%') : undefined,
        overflowY: expanded ? 'auto' : undefined,
        padding: expanded
          ? `${redesignSpacing.md}px ${redesignSpacing.lg}px`
          : `${redesignSpacing.xs}px ${redesignSpacing.lg}px`,
        borderBottom: `1px solid ${redesignHairline.standard}`,
        background: redesignSurface.base,
        color: redesignText.body,
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          // Écran étroit : le résumé passe à la ligne plutôt que de sortir du cadre.
          flexWrap: 'wrap',
          columnGap: redesignSpacing.md,
          rowGap: redesignSpacing.xs,
          minWidth: 0,
        }}
      >
        <span style={monoLabel}>Fiche de scène</span>
        {isNewScene ? (
          <span style={{ ...monoLabel, whiteSpace: 'normal' }}>
            Nouvelle scène{readOnly ? '' : ' · chaque champ s’écrit sur place'}
          </span>
        ) : null}
        {isDeduced ? (
          <span style={{ ...monoLabel, color: redesignAccent.text }}>Déduite — vérifier</span>
        ) : null}
        {readOnly ? <span style={monoLabel}>Lecture seule</span> : null}
        {expanded ? (
          <span style={{ flex: 1 }} />
        ) : (
          <div
            data-testid="scene-sheet-summary"
            style={{
              flex: '1 1 260px',
              minWidth: 0,
              display: 'flex',
              alignItems: 'center',
              gap: redesignSpacing.md,
              fontSize: '12.5px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
            }}
          >
            <span
              style={{
                ...ellipsis,
                fontFamily: redesignFont.serif,
                fontSize: '15px',
                color: redesignText.strong,
                flex: '0 1 auto',
              }}
            >
              {title}
            </span>
            <span
              aria-hidden="true"
              style={{ width: 1, height: 16, flex: 'none', background: redesignHairline.strong }}
            />
            <span
              role="group"
              aria-label="Distribution"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: redesignSpacing.xs,
                flex: '0 1 auto',
                minWidth: 0,
                overflow: 'hidden',
              }}
            >
              {sheet.npcs.map((npc, index) => (
                <DistributionChip key={`${index}:${npc.name}`} name={npc.name} role="PNJ" color={chipColor(npc.name, sheet.npcs)} />
              ))}
              {sheet.npcs.length === 0 ? <span>PNJ à préciser</span> : null}
              {sheet.pc?.name ? (
                <DistributionChip name={sheet.pc.name} role="PJ" color={null} />
              ) : (
                <span>PJ à préciser</span>
              )}
            </span>
            <span style={{ ...ellipsis, flex: '0 1 auto', color: redesignText.secondary }}>
              {sheet.place?.name || 'lieu à préciser'}
            </span>
            <span style={{ ...ellipsis, flex: '1 1 0', color: redesignText.muted }}>
              {brief || 'sans brief'}
            </span>
          </div>
        )}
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
      </div>

      {expanded ? (
        <SceneSheetFields
          sheet={sheet}
          title={title}
          readOnly={readOnly}
          spellings={issues.spellings}
          emptyNodeIds={issues.emptyNodeIds}
        />
      ) : null}
    </section>
  )
}

function SceneSheetFields({
  sheet,
  title,
  readOnly,
  spellings,
  emptyNodeIds,
}: {
  sheet: SceneSheet
  title: string
  readOnly: boolean
  spellings: ReturnType<typeof findSpeakerIssues>['spellings']
  emptyNodeIds: string[]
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
    updateScene((current) => ({
      ...current,
      place: value.trim()
        ? { name, entryId: typeof pageId === 'string' ? pageId : null }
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
        </label>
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
