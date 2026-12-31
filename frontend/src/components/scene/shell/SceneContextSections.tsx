/**
 * Sections du tiroir Contexte (board `Contexte`) : une par partie du prompt, dans l'ordre du
 * board, avec ses tokens comptés par le serveur. Les fiches liées se retirent, passent en
 * extrait ou en complet, et s'ajoutent (« + Ajouter une fiche @ ») ; PNJ, PJ et lieu restent
 * en verrou. Les fiches choisies par la recherche ou gardées suivent
 * celles de l'auteur, avec leur raison et ses gestes (`contextFicheRows`), puis celles que le GDD n'a
 * plus et les fiches écartées.
 */
import { Fragment, useEffect, useId, useMemo, useState } from 'react'
import { useSceneFicheStatus } from '../../../hooks/useSceneFicheStatus'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useGddRevisionStore } from '../../../store/gddRevisionStore'
import { useGraphStore } from '../../../store/graphStore'
import { mentionCatalogs, useSceneCatalogStore } from '../../../store/sceneCatalogStore'
import { useSceneProfileStore } from '../../../store/sceneProfileStore'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import type { ContextSelection } from '../../../types/api'
import type { PromptPreviewItem, PromptPreviewSection } from '../../../types/graph'
import { dropFiche, keepFiche, lostFiches, unkeepFiche } from '../../../utils/sceneFicheChoices'
import { pageKey, sceneGddSearch } from '../../../utils/sceneSearch'
import {
  addMentionedEntry,
  CATEGORIES_WITH_MODE,
  NARRATIVE_CATEGORIES,
  removeLinkedEntry,
  sceneAuthorProfileId,
  type MentionCategory,
  type NarrativeCategory,
  type SceneSheet,
} from '../../../utils/sceneSheet'
import { speakerKey } from '../../../utils/sceneDramatis'
import { useFieldHelp } from '../../help/useFieldHelp'
import { CatalogFailureNotice } from '../../shared/CatalogFailureNotice'
import { ChosenFicheReason } from './ChosenFicheReason'
import { DroppedFiches } from './DroppedFiches'
import { LostFicheRow } from './LostFicheRow'
import { ficheRow, type FicheRow } from './contextFicheRows'
import { FicheInitials } from './FicheInitials'
import {
  CATEGORY_TAGS,
  SECTION_RAMP,
  descStyle,
  drawerLinkStyle,
  formatTokens,
  itemNoteStyle,
  itemRowStyle,
  monoCaps,
  sectionStyle,
} from './contextDrawerStyles'

const SECTION_NAMES: Record<PromptPreviewSection['key'], string> = {
  scene: 'Fiche de scène',
  linked: 'Fiches liées',
  path: 'Chemin parcouru',
  author_profile: "Consignes du profil d'auteur",
  technical: 'Instructions techniques',
}

const SECTION_DESCRIPTIONS: Partial<Record<PromptPreviewSection['key'], string>> = {
  scene: 'Titre, PNJ, PJ, lieu, brief et ton de la scène.',
  technical: 'Format Unity, tests et leurs issues, traits et effets.',
}

const LOCK_TITLE = 'PNJ, PJ et lieu se changent dans la fiche de scène'
const ADD_LIMIT = 8

function sectionLabel(section: PromptPreviewSection, rows: number): string {
  if (section.key === 'linked') return `${section.label} · ${rows}`
  if (section.key === 'path') {
    const replies = section.items.filter((item) => item.tag === 'RÉPLIQUE').length
    return replies > 0 ? `${section.label} · ${replies} RÉPLIQUE${replies > 1 ? 'S' : ''}` : section.label
  }
  return section.label
}

/** Barre de répartition : un segment par section, dans l'ordre du board. */
export function SectionBar({ sections }: { sections: PromptPreviewSection[] }) {
  return (
    <div
      role="img"
      aria-label="Répartition des tokens par section"
      style={{ display: 'flex', gap: 2, height: 6, margin: '9px 0' }}
    >
      {sections.map((section, index) => (
        <span
          key={section.key}
          style={{
            flex: Math.max(1, section.tokens),
            minWidth: 3,
            borderRadius: 2,
            background: SECTION_RAMP[index % SECTION_RAMP.length],
          }}
        />
      ))}
    </div>
  )
}

/** « garder », « GARDÉE », « écarter » : gestes de l'auteur sur une fiche choisie. */
function ChoiceGestures({ name, id, kept }: { name: string; id: string; kept: boolean }) {
  const updateScene = useGraphStore((s) => s.updateScene)
  return (
    <>
      <button
        type="button"
        aria-label={kept ? `Ne plus garder ${name}` : `Garder ${name}`}
        title={kept ? 'Ne plus garder' : undefined}
        style={{ ...drawerLinkStyle, ...(kept ? monoCaps(10, '0.08em', redesignAccent.text) : {}), minHeight: 24 }}
        onClick={() => updateScene((sheet) => (kept ? unkeepFiche(sheet, id) : keepFiche(sheet, id)))}
      >
        {kept ? 'GARDÉE' : 'garder'}
      </button>
      <button
        type="button"
        aria-label={`Écarter ${name}`}
        style={{ ...drawerLinkStyle, minHeight: 24 }}
        onClick={() => updateScene((sheet) => dropFiche(sheet, id))}
      >
        écarter
      </button>
    </>
  )
}

function ItemRow({
  item,
  avatar,
  category,
  row,
  readOnly,
}: {
  item: PromptPreviewItem
  avatar: boolean
  /** Étiquette de catégorie ; vide quand une raison la donne déjà. */
  category: string
  row: FicheRow | null
  readOnly: boolean
}) {
  const updateScene = useGraphStore((s) => s.updateScene)
  const tag = item.tag ?? category
  const muted = item.tag === 'RÉFÉRENCE'
  const mode = row?.mode
  return (
    <li
      data-testid="context-drawer-item"
      style={itemRowStyle}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        {avatar && <FicheInitials name={item.name} />}
        <span
          style={{
            fontSize: '13px',
            color: muted ? redesignText.secondary : redesignText.body,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {item.name}
        </span>
        {tag && <span style={monoCaps(10, '0.06em')}>{tag}</span>}
      </span>
      <span style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: 9, justifyContent: 'flex-end' }}>
        {row?.lock && (
          <span title={LOCK_TITLE} style={monoCaps(10, '0.08em')}>
            {row.lock}
          </span>
        )}
        {mode &&
          (mode.toggle && !readOnly ? (
            <button
              type="button"
              style={{
                ...drawerLinkStyle,
                ...monoCaps(10, '0.08em', mode.label === 'COMPLET' ? redesignText.strong : redesignText.secondary),
                minHeight: 24,
              }}
              aria-label={`${item.name} : ${mode.action}`}
              title={mode.title}
              onClick={() => updateScene(mode.toggle!)}
            >
              {mode.label}
            </button>
          ) : (
            <span style={monoCaps(10, '0.08em', redesignText.secondary)}>{mode.label}</span>
          ))}
        {row?.removable && !readOnly && (
          <button
            type="button"
            style={drawerLinkStyle}
            aria-label={`Retirer ${item.name}`}
            onClick={() => updateScene((sheet) => removeLinkedEntry(sheet, item.category ?? '', item.name, item.fiche_id ?? undefined))}
          >
            retirer
          </button>
        )}
      </span>
      <span style={{ ...monoCaps(10.5, '0'), textAlign: 'right' }}>{formatTokens(item.tokens)}</span>
      {row?.sectionsGone && (
        <p style={itemNoteStyle}>
          Les {row.sectionsGone === 'PASSAGES' ? 'passages choisis' : 'sections choisies'} n’existent plus : extrait habituel envoyé.
        </p>
      )}
      {row?.reason && row.element && (
        <ChosenFicheReason element={row.element} label={row.reason} onExcerpt={row.onExcerpt}>
          {row.choiceId &&
            (readOnly ? (
              row.kept && <span style={monoCaps(10, '0.08em', redesignAccent.text)}>GARDÉE</span>
            ) : (
              <ChoiceGestures name={item.name} id={row.choiceId} kept={row.kept} />
            ))}
        </ChosenFicheReason>
      )}
    </li>
  )
}

interface AddCandidate {
  category: MentionCategory | NarrativeCategory
  name: string
  entryId: string | null
}

/**
 * « + Ajouter une fiche @ » : recherche dans les catalogues de la fiche, structures, chapitres et
 * scènes du GDD compris (lus à l'ouverture du champ) ; ajout en complet.
 */
function AddFiche({ sheet }: { sheet: SceneSheet }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const listId = useId()
  const characters = useSceneCatalogStore((s) => s.characters)
  const places = useSceneCatalogStore((s) => s.places)
  const items = useSceneCatalogStore((s) => s.items)
  const species = useSceneCatalogStore((s) => s.species)
  const communities = useSceneCatalogStore((s) => s.communities)
  const structures = useSceneCatalogStore((s) => s.narrative_structures)
  const chapters = useSceneCatalogStore((s) => s.chapters)
  const scenes = useSceneCatalogStore((s) => s.scenes)
  const incomplete = useSceneCatalogStore(
    (s) => s.narrativeFailure !== null || Object.keys(s.failures).length > 0,
  )
  const gddRevision = useGddRevisionStore((s) => s.revision)
  useEffect(() => {
    if (open) void useSceneCatalogStore.getState().loadNarrative(gddRevision)
  }, [open, gddRevision])
  const updateScene = useGraphStore((s) => s.updateScene)

  const candidates = useMemo((): AddCandidate[] => {
    const wanted = speakerKey(query)
    if (!wanted) return []
    const catalogs = {
      ...mentionCatalogs({ characters, places, items, species, communities }),
      narrative_structures: structures,
      chapters,
      scenes,
    }
    const held = new Set(
      [
        ...sheet.linkedEntries.map((entry) => `${entry.category}:${speakerKey(entry.name)}`),
        ...sheet.npcs.map((npc) => `characters:${speakerKey(npc.name)}`),
        ...(sheet.pc ? [`characters:${speakerKey(sheet.pc.name)}`] : []),
        ...(sheet.place ? [`locations:${speakerKey(sheet.place.name)}`] : []),
      ],
    )
    const found: Array<AddCandidate & { rank: number }> = []
    for (const category of [...CATEGORIES_WITH_MODE, ...NARRATIVE_CATEGORIES]) {
      for (const entry of catalogs[category]) {
        const at = speakerKey(entry.name).indexOf(wanted)
        if (at < 0 || held.has(`${category}:${speakerKey(entry.name)}`)) continue
        const pageId = entry.data?.notion_page_id
        found.push({
          category,
          name: entry.name,
          entryId: typeof pageId === 'string' ? pageId : null,
          rank: at === 0 ? 0 : 1,
        })
      }
    }
    return found.sort((a, b) => a.rank - b.rank).slice(0, ADD_LIMIT)
  }, [query, sheet, characters, places, items, species, communities, structures, chapters, scenes])

  const add = (candidate: AddCandidate) => {
    updateScene((current) => addMentionedEntry(current, candidate.category, candidate.name, candidate.entryId))
    setQuery('')
    setOpen(false)
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{
          ...drawerLinkStyle,
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          margin: '3px 0 0 17px',
          color: redesignText.body,
        }}
      >
        + Ajouter une fiche
        <span style={monoCaps(10, '0.05em')}>@</span>
      </button>
    )
  }
  return (
    <div
      // Le champ vide se referme quand le focus quitte le bloc, pas quand il va sur « Réessayer ».
      onBlur={(event) => {
        if (!query && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      style={{ margin: '5px 0 0 17px', display: 'flex', flexDirection: 'column', gap: 5 }}
    >
      <input
        autoFocus
        type="search"
        role="combobox"
        aria-expanded={candidates.length > 0}
        aria-controls={listId}
        aria-label="Chercher une fiche du GDD"
        placeholder="@ nom de la fiche"
        value={query}
        spellCheck={false}
        onChange={(event) => setQuery(event.target.value.replace(/^@/, ''))}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && candidates[0]) {
            event.preventDefault()
            add(candidates[0])
          }
        }}
        style={{
          height: 28,
          boxSizing: 'border-box',
          padding: '0 9px',
          borderRadius: redesignRadius.control,
          border: `1px solid ${redesignControl.inputBorder}`,
          background: redesignSurface.panel,
          color: redesignText.strong,
          fontFamily: redesignFont.sans,
          fontSize: '12.5px',
        }}
      />
      <CatalogFailureNotice narrative />
      <ul id={listId} role="listbox" aria-label="Fiches du GDD" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {candidates.map((candidate) => (
          <li key={`${candidate.category}:${candidate.name}`} role="option" aria-selected={false}>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => add(candidate)}
              style={{
                ...drawerLinkStyle,
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                gap: 9,
                padding: '3px 0',
                color: redesignText.body,
                fontSize: '13px',
              }}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{candidate.name}</span>
              <span style={monoCaps(10, '0.06em')}>{CATEGORY_TAGS[candidate.category]}</span>
            </button>
          </li>
        ))}
        {query && candidates.length === 0 && !incomplete && (
          <li style={{ fontSize: '12px', color: redesignText.muted }}>Aucune fiche de ce nom à ajouter.</li>
        )}
      </ul>
    </div>
  )
}

export function SceneContextSections({
  sections,
  sheet,
  selections,
}: {
  sections: PromptPreviewSection[]
  sheet: SceneSheet
  /** Fiches telles que la génération les envoie. */
  selections: ContextSelection
}) {
  const readOnly = useSceneReadOnly()
  const profileId = sceneAuthorProfileId(sheet)
  const profileName = useSceneProfileStore(
    (s) => s.voices.find((voice) => voice.id === profileId)?.name,
  )
  const searched = sceneGddSearch(sheet) !== null
  const joined = selections.gdd_search !== undefined
  const { missing, sectionsGone } = useSceneFicheStatus()
  const lost = lostFiches(sheet, missing)
  const lostIds = new Set(lost.map(({ element }) => pageKey(element.id)))

  const partHelp = useFieldHelp('sentPart')

  return (
    <>
      {sections.map((section, index) => {
        const linked = section.key === 'linked'
        const rows = section.items
          .map((item) => ({ item, row: linked ? ficheRow(item, sheet, selections, sectionsGone) : null }))
          // Un aperçu d'avant la perte montre encore la fiche.
          .filter(({ item, row }) => !linked || (row !== null && !(item.chosen && lostIds.has(pageKey(item.fiche_id ?? '')))))
        const chosen = linked ? rows.filter(({ item }) => item.chosen) : []
        const description =
          linked && rows.length === 0
            ? "Aucune fiche liée : le modèle ne connaîtra que ce que dit la scène."
            : SECTION_DESCRIPTIONS[section.key]
        return (
          <section
            key={section.key}
            aria-label={SECTION_NAMES[section.key]}
            data-testid={`context-drawer-section-${section.key}`}
            style={sectionStyle}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 2,
                  background: SECTION_RAMP[index % SECTION_RAMP.length],
                }}
              />
              <span style={monoCaps(10, '0.1em', redesignText.secondary)}>{sectionLabel(section, rows.length)}</span>
              {linked && rows.length > 0 && partHelp.button}
              {section.key === 'author_profile' && profileName && (
                <span style={{ fontSize: '13px', color: redesignText.body }}>{profileName}</span>
              )}
              <span style={{ flex: 1 }} />
              <span style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.body }}>
                ≈ {formatTokens(section.tokens)}
              </span>
            </div>
            {linked && rows.length > 0 && partHelp.note}
            {description && <p style={descStyle}>{description}</p>}
            {(rows.length > 0 || (linked && lost.length > 0)) && (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {rows.map(({ item, row }, itemIndex) => (
                  <Fragment key={`${item.category ?? ''}:${item.fiche_id ?? item.name}:${itemIndex}`}>
                    {item === chosen[0]?.item && (
                      <li style={{ ...monoCaps(10, '0.08em'), padding: '7px 0 2px 17px' }}>
                        {searched ? 'CHOISIES PAR LA RECHERCHE' : 'GARDÉES'} · {chosen.length}
                      </li>
                    )}
                    <ItemRow
                      item={item}
                      avatar={linked && (joined || item.category === 'characters')}
                      category={searched || item.chosen ? '' : (CATEGORY_TAGS[item.category ?? ''] ?? '')}
                      row={row}
                      readOnly={readOnly}
                    />
                  </Fragment>
                ))}
                {linked && lost.map((fiche) => <LostFicheRow key={fiche.element.id} fiche={fiche} readOnly={readOnly} />)}
              </ul>
            )}
            {linked && !readOnly && <AddFiche sheet={sheet} />}
            {linked && <DroppedFiches sheet={sheet} sent={section.items} />}
          </section>
        )
      })}
    </>
  )
}
