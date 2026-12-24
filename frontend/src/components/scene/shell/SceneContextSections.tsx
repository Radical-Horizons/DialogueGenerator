/**
 * Sections du tiroir Contexte (board `Contexte`) : une par partie du prompt, dans l'ordre du
 * board, avec ses tokens comptés par le serveur. Les fiches liées se retirent, passent en
 * extrait ou en complet, et s'ajoutent (« + Ajouter une fiche @ ») ; PNJ, PJ et lieu restent
 * en verrou, un figurant n'a pas d'action. Sous une recherche (story 15.4), les fiches choisies
 * suivent celles de l'auteur avec leur raison, et le mode d'une fiche cherchée est une étiquette.
 */
import { Fragment, useId, useMemo, useState } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { mentionCatalogs, useSceneCatalogStore } from '../../../store/sceneCatalogStore'
import { useSceneProfileStore } from '../../../store/sceneProfileStore'
import {
  redesignControl,
  redesignFont,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import type { PromptPreviewItem, PromptPreviewSection } from '../../../types/graph'
import type { SceneGddSearch, SelectedElement } from '../../../types/sceneSearch'
import { entityInitials } from '../../../utils/entityInitials'
import { chosenReason, findSearchElement, isImposed, searchModeLabel, type SearchModeLabel } from '../../../utils/sceneSearch'
import {
  addMentionedEntry,
  CATEGORIES_WITH_MODE,
  removeLinkedEntry,
  sceneAuthorProfileId,
  setLinkedEntryMode,
  speakerKey,
  type MentionCategory,
  type SceneSheet,
} from '../../../utils/sceneSheet'
import { ChosenFicheReason } from './ChosenFicheReason'
import {
  SECTION_RAMP,
  descStyle,
  drawerLinkStyle,
  formatTokens,
  monoCaps,
  sectionStyle,
} from './contextDrawerStyles'

const CATEGORY_TAGS: Record<string, string> = {
  characters: 'PERSONNAGES',
  locations: 'LIEUX',
  items: 'OBJETS',
  species: 'ESPÈCES',
  communities: 'COMMUNAUTÉS',
  dialogues_examples: 'DIALOGUES',
  narrative_structures: 'STRUCTURES',
  chapters: 'CHAPITRES',
  scenes: 'SCÈNES',
}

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

function sectionLabel(section: PromptPreviewSection): string {
  if (section.key === 'linked') return `${section.label} · ${section.items.length}`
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

interface LinkedAction {
  lock?: string
  mode?: 'full' | 'excerpt'
  removable: boolean
}

function linkedAction(item: PromptPreviewItem, sheet: SceneSheet): LinkedAction {
  if (item.role === 'PNJ' || item.role === 'PJ' || item.role === 'LIEU') {
    return { lock: item.role, removable: false }
  }
  if (item.role === 'FIGURANT') return { removable: false }
  const key = speakerKey(item.name)
  const entry = sheet.linkedEntries.find(
    (linked) => linked.category === item.category && speakerKey(linked.name) === key,
  )
  if (entry) {
    const hasMode = (CATEGORIES_WITH_MODE as readonly string[]).includes(entry.category)
    return { removable: true, mode: hasMode ? (entry.mode === 'excerpt' ? 'excerpt' : 'full') : undefined }
  }
  if (item.category === 'characters' && sheet.npcs.some((npc) => speakerKey(npc.name) === key)) {
    return { lock: 'PNJ', removable: false }
  }
  return { removable: false }
}

/** Ce que la recherche dit d'une ligne : étiquette de mode et raison. */
interface SearchedRow {
  element: SelectedElement
  mode: SearchModeLabel
  reason: string | null
  /** Région du lieu : l'extrait habituel part aussi, le modèle n'a pu qu'y ajouter. */
  onExcerpt: boolean
}

/**
 * Une fiche choisie, ou une fiche de l'auteur imposée au lancement. Une fiche que l'auteur a
 * ajoutée depuis suit sa propre règle : elle garde son bouton de mode. La région du lieu, jamais
 * dans la fiche de scène, reçoit les sections que le modèle y a prises.
 */
function searchedRow(
  item: PromptPreviewItem,
  search: SceneGddSearch | null,
  sheet: SceneSheet,
): SearchedRow | null {
  const element = findSearchElement(search, item.category, item.name, item.fiche_id)
  if (!search || !element) return null
  const isRegion = item.role === 'LIEU' && speakerKey(item.name) !== speakerKey(sheet.place?.name ?? '')
  if (!item.chosen && !isImposed(element) && !isRegion) return null
  const onExcerpt = isRegion && !item.chosen && !isImposed(element)
  const added = element.sections.filter((section) => section.added).map((section) => section.title)
  return {
    element,
    mode: onExcerpt ? (added.length > 0 ? 'SECTIONS' : 'EXTRAIT') : searchModeLabel(element),
    onExcerpt,
    reason: item.chosen
      ? chosenReason(search, item.category ?? '', element)
      : added.length > 0
        ? `+ ${added.join(', ')}`
        : null,
  }
}

function ItemRow({
  item,
  avatar,
  underSearch,
  searched,
  action,
  onRemove,
  onToggleMode,
}: {
  item: PromptPreviewItem
  avatar: boolean
  /** La scène porte une recherche : la catégorie s'efface, la raison la donne. */
  underSearch: boolean
  searched: SearchedRow | null
  action?: LinkedAction
  onRemove?: () => void
  onToggleMode?: () => void
}) {
  const category = underSearch ? '' : (CATEGORY_TAGS[item.category ?? ''] ?? '')
  const tag = item.role === 'FIGURANT' ? 'FIGURANT' : (item.tag ?? category)
  const muted = item.tag === 'RÉFÉRENCE'
  return (
    <li
      data-testid="context-drawer-item"
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr) auto 52px',
        columnGap: 9,
        alignItems: 'center',
        minHeight: 25,
        paddingLeft: 17,
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        {avatar && (
          <span
            aria-hidden="true"
            style={{
              width: 18,
              height: 18,
              flex: 'none',
              borderRadius: redesignRadius.chip,
              background: redesignSurface.nodeHeader,
              color: redesignText.body,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: redesignFont.mono,
              fontSize: '10px',
            }}
          >
            {entityInitials(item.name)}
          </span>
        )}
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
      <span style={{ textAlign: 'right', display: 'flex', gap: 9, justifyContent: 'flex-end' }}>
        {action?.lock && (
          <span title={LOCK_TITLE} style={monoCaps(10, '0.08em')}>
            {action.lock}
          </span>
        )}
        {searched && <span style={monoCaps(10, '0.08em', redesignText.secondary)}>{searched.mode}</span>}
        {action?.mode && !searched && (
          <button
            type="button"
            style={{ ...drawerLinkStyle, ...monoCaps(10, '0.08em', redesignText.secondary) }}
            aria-label={`${item.name} : ${action.mode === 'full' ? 'passer en extrait' : 'passer en complet'}`}
            onClick={onToggleMode}
          >
            {action.mode === 'full' ? 'COMPLET' : 'EXTRAIT'}
          </button>
        )}
        {action?.removable && (
          <button type="button" style={drawerLinkStyle} aria-label={`Retirer ${item.name}`} onClick={onRemove}>
            retirer
          </button>
        )}
      </span>
      <span style={{ ...monoCaps(10.5, '0'), textAlign: 'right' }}>{formatTokens(item.tokens)}</span>
      {searched?.reason && (
        <ChosenFicheReason element={searched.element} label={searched.reason} onExcerpt={searched.onExcerpt} />
      )}
    </li>
  )
}

interface AddCandidate {
  category: MentionCategory
  name: string
  entryId: string | null
}

/** « + Ajouter une fiche @ » : recherche dans les catalogues de la fiche, ajout en complet. */
function AddFiche({ sheet }: { sheet: SceneSheet }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const listId = useId()
  const characters = useSceneCatalogStore((s) => s.characters)
  const places = useSceneCatalogStore((s) => s.places)
  const items = useSceneCatalogStore((s) => s.items)
  const species = useSceneCatalogStore((s) => s.species)
  const communities = useSceneCatalogStore((s) => s.communities)
  const updateScene = useGraphStore((s) => s.updateScene)

  const candidates = useMemo((): AddCandidate[] => {
    const wanted = speakerKey(query)
    if (!wanted) return []
    const catalogs = mentionCatalogs({ characters, places, items, species, communities })
    const held = new Set(
      [
        ...sheet.linkedEntries.map((entry) => `${entry.category}:${speakerKey(entry.name)}`),
        ...sheet.npcs.map((npc) => `characters:${speakerKey(npc.name)}`),
        ...(sheet.pc ? [`characters:${speakerKey(sheet.pc.name)}`] : []),
        ...(sheet.place ? [`locations:${speakerKey(sheet.place.name)}`] : []),
      ],
    )
    const found: Array<AddCandidate & { rank: number }> = []
    for (const category of CATEGORIES_WITH_MODE) {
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
  }, [query, sheet, characters, places, items, species, communities])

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
    <div style={{ margin: '5px 0 0 17px', display: 'flex', flexDirection: 'column', gap: 5 }}>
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
        onBlur={() => {
          if (!query) setOpen(false)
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
        {query && candidates.length === 0 && (
          <li style={{ fontSize: '12px', color: redesignText.muted }}>Aucune fiche de ce nom à ajouter.</li>
        )}
      </ul>
    </div>
  )
}

export function SceneContextSections({
  sections,
  sheet,
  search,
}: {
  sections: PromptPreviewSection[]
  sheet: SceneSheet
  /** Recherche gardée par la scène (story 15.4) ; `null` : écran d'avant. */
  search: SceneGddSearch | null
}) {
  const updateScene = useGraphStore((s) => s.updateScene)
  const profileId = sceneAuthorProfileId(sheet)
  const profileName = useSceneProfileStore(
    (s) => s.voices.find((voice) => voice.id === profileId)?.name,
  )

  return (
    <>
      {sections.map((section, index) => {
        const linked = section.key === 'linked'
        const chosen = linked ? section.items.filter((item) => item.chosen) : []
        const description =
          section.key === 'linked' && section.items.length === 0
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
              <span style={monoCaps(10, '0.1em', redesignText.secondary)}>{sectionLabel(section)}</span>
              {section.key === 'author_profile' && profileName && (
                <span style={{ fontSize: '13px', color: redesignText.body }}>{profileName}</span>
              )}
              <span style={{ flex: 1 }} />
              <span style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.body }}>
                ≈ {formatTokens(section.tokens)}
              </span>
            </div>
            {description && <p style={descStyle}>{description}</p>}
            {section.items.length > 0 && (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {section.items.map((item, itemIndex) => {
                  const action = linked && !item.chosen ? linkedAction(item, sheet) : undefined
                  return (
                    <Fragment key={`${item.category ?? ''}:${item.name}:${itemIndex}`}>
                      {item === chosen[0] && (
                        <li style={{ ...monoCaps(10, '0.08em'), padding: '7px 0 2px 17px' }}>
                          CHOISIES PAR LA RECHERCHE · {chosen.length}
                        </li>
                      )}
                      <ItemRow
                        item={item}
                        avatar={linked && (search !== null || item.category === 'characters')}
                        underSearch={linked && search !== null}
                        searched={linked ? searchedRow(item, search, sheet) : null}
                        action={action}
                        onRemove={() =>
                          updateScene((current) => removeLinkedEntry(current, item.category ?? '', item.name))
                        }
                        onToggleMode={() =>
                          updateScene((current) =>
                            setLinkedEntryMode(
                              current,
                              item.category ?? '',
                              item.name,
                              action?.mode === 'full' ? 'excerpt' : 'full',
                            ),
                          )
                        }
                      />
                    </Fragment>
                  )
                })}
              </ul>
            )}
            {section.key === 'linked' && <AddFiche sheet={sheet} />}
          </section>
        )
      })}
    </>
  )
}
