/**
 * Palette de commandes avec recherche globale (Ctrl+K).
 */
import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import {
  redesignBackdrop,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignMonoLabelStyle,
  redesignRadius,
  redesignSpacing,
  redesignText,
} from '../../theme/redesignTokens'
import { listItemSelectionStyle } from '../../theme/selectionTokens'
import { filterCommandPaletteItems, type CommandPaletteItem } from '../../hooks/useCommandPalette'
import { useOpenHelp } from '../../hooks/useOpenHelp'
import * as contextAPI from '../../api/context'
import * as unityDialoguesAPI from '../../api/unityDialogues'
import { fichesHref } from '../fiches/gddFichesModel'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { SCENE_HOME_HREF } from '../scene/shell/legacyRoutes'
import { buildSceneHref } from '../../utils/sceneRoute'
import { scrollBehavior } from '../../utils/appearance'

export interface CommandPaletteProps {
  isOpen: boolean
  onClose: () => void
  /** Espace au-dessus du clavier logiciel (visual viewport), story 17.4 */
  keyboardBottomInsetPx?: number
}

const CATEGORY_LABELS: Record<CommandPaletteItem['category'], string> = {
  action: 'Actions',
  character: 'Personnages',
  location: 'Lieux',
  item: 'Objets',
  dialogue: 'Dialogues Unity',
  navigation: 'Navigation',
}

export function CommandPalette({ isOpen, onClose, keyboardBottomInsetPx = 0 }: CommandPaletteProps) {
  const navigate = useNavigate()
  const { openHelp } = useOpenHelp()
  const [searchQuery, setSearchQuery] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState(0)
  const [items, setItems] = useState<CommandPaletteItem[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const isGuest = useAuthStore(selectIsGuest)

  // Charger les données au montage ou quand la palette s'ouvre
  useEffect(() => {
    if (!isOpen) return

    const loadData = async () => {
      setIsLoading(true)
      try {
        const [charactersRes, locationsRes, itemsRes, dialoguesRes] = await Promise.all([
          contextAPI.listCharacters({ fields: 'index' }).catch(() => ({ characters: [] })),
          contextAPI.listLocations({ fields: 'index' }).catch(() => ({ locations: [] })),
          contextAPI.listItems({ fields: 'index' }).catch(() => ({ items: [] })),
          unityDialoguesAPI.listUnityDialogues().catch(() => ({ dialogues: [] })),
        ])

        const newItems: CommandPaletteItem[] = []

        // Navigation (la génération se fait dans la scène, story 20.11 lot D)
        newItems.push(
          {
            id: 'nav:unity',
            label: 'Aller aux scènes',
            description: 'Accueil des scènes : liste, collections, export par lot',
            category: 'navigation',
            action: () => {
              navigate(SCENE_HOME_HREF)
              onClose()
            },
            keywords: ['scènes', 'unity', 'dialogues', 'accueil'],
          },
          {
            id: 'nav:help',
            label: "Ouvrir l'aide",
            description: 'Guides et recherche',
            category: 'navigation',
            action: () => {
              openHelp()
              onClose()
            },
            keywords: ['aide', 'guides', 'documentation'],
          },
        )
        if (!isGuest) {
          newItems.push({
            id: 'nav:usage',
            label: 'Aller aux Statistiques',
            description: 'Naviguer vers les statistiques d\'usage',
            category: 'navigation',
            action: () => {
              navigate('/usage')
              onClose()
            },
            keywords: ['usage', 'stats', 'statistiques'],
          })
        }

        // Personnages, lieux, objets : chacun ouvre sa fiche
        const addFiches = (
          category: 'character' | 'location' | 'item',
          fichesCategory: string,
          kind: string,
          entries: Array<{ name: string; data?: Record<string, unknown> }>,
        ) => {
          for (const { name, data } of entries) {
            const ficheId = data?.notion_page_id
            newItems.push({
              id: `${category}:${name}`,
              label: name,
              description: `${kind} : ouvrir sa fiche`,
              category,
              action: () => {
                navigate(fichesHref(fichesCategory, typeof ficheId === 'string' ? ficheId : null))
                onClose()
              },
              keywords: [name],
            })
          }
        }
        addFiches('character', 'personnages', 'Personnage', charactersRes.characters)
        addFiches('location', 'lieux', 'Lieu', locationsRes.locations)
        addFiches('item', 'objets', 'Objet', itemsRes.items)

        // Dialogues Unity
        dialoguesRes.dialogues.forEach((dialogue) => {
          newItems.push({
            id: `dialogue:${dialogue.filename}`,
            label: dialogue.title || dialogue.filename,
            description: `Ouvrir la scène : ${dialogue.filename}`,
            category: 'dialogue',
            action: () => {
              navigate(buildSceneHref(dialogue.filename))
              onClose()
            },
            keywords: [dialogue.filename, dialogue.title || ''],
          })
        })

        setItems(newItems)
      } catch (err) {
        console.error('Erreur lors du chargement des données de la commande palette:', err)
      } finally {
        setIsLoading(false)
      }
    }

    loadData()
  }, [isGuest, isOpen, navigate, onClose, openHelp])

  // Filtrer les items
  const filteredItems = useMemo(() => {
    return filterCommandPaletteItems(items, searchQuery)
  }, [items, searchQuery])

  // Grouper par catégorie
  const groupedItems = useMemo(() => {
    const groups: Record<string, CommandPaletteItem[]> = {}
    filteredItems.forEach((item) => {
      if (!groups[item.category]) {
        groups[item.category] = []
      }
      groups[item.category].push(item)
    })
    return groups
  }, [filteredItems])

  // Focus sur l'input quand la palette s'ouvre
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus()
      setSearchQuery('')
      setHighlightedIndex(0)
    }
  }, [isOpen])

  // Navigation au clavier
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setHighlightedIndex((prev) => Math.min(prev + 1, filteredItems.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setHighlightedIndex((prev) => Math.max(prev - 1, 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        if (filteredItems[highlightedIndex]) {
          filteredItems[highlightedIndex].action()
        }
      } else if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      }
    },
    [filteredItems, highlightedIndex, onClose]
  )

  // Scroll vers l'élément surligné
  useEffect(() => {
    if (listRef.current && filteredItems.length > 0) {
      const itemElement = listRef.current.querySelector(`[data-item-index="${highlightedIndex}"]`)
      if (itemElement) {
        itemElement.scrollIntoView?.({ block: 'nearest', behavior: scrollBehavior() })
      }
    }
  }, [highlightedIndex, filteredItems.length])

  if (!isOpen) return null

  const kbdStyle: React.CSSProperties = {
    fontFamily: redesignFont.mono,
    fontSize: '10.5px',
    color: redesignText.muted,
    padding: '1px 5px',
    border: `1px solid ${redesignHairline.strong}`,
    borderRadius: '3px',
    backgroundColor: 'transparent',
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: redesignBackdrop.a50,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '20vh',
        zIndex: 10000,
      }}
      onClick={onClose}
    >
      <div
        data-shell-keyboard-zone="true"
        style={{
          backgroundColor: theme.background.elevated,
          border: `1px solid ${redesignHairline.strong}`,
          borderRadius: `${redesignRadius.frame}px`,
          padding: `${redesignSpacing.md}px`,
          // `1rem` conservé : `CommandPalette.keyboard.test.tsx` (17.4) vérifie cette expression.
          paddingBottom: `calc(1rem + ${keyboardBottomInsetPx}px)`,
          width: '90%',
          maxWidth: '600px',
          maxHeight: '60vh',
          overflow: 'hidden',
          boxShadow: theme.shadow.card,
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Champ de recherche */}
        <input
          ref={inputRef}
          type="text"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value)
            setHighlightedIndex(0)
          }}
          onKeyDown={handleKeyDown}
          placeholder="Rechercher des actions, personnages, lieux, dialogues..."
          style={{
            width: '100%',
            boxSizing: 'border-box',
            padding: `${redesignSpacing.sm}px ${redesignSpacing.md}px`,
            fontSize: remSize('section'),
            backgroundColor: theme.input.background,
            color: redesignText.strong,
            border: `1px solid ${redesignControl.inputBorder}`,
            borderRadius: `${redesignRadius.control}px`,
            marginBottom: `${redesignSpacing.sm}px`,
          }}
        />

        {/* Liste des résultats */}
        <div
          ref={listRef}
          style={{
            flex: 1,
            overflowY: 'auto',
            maxHeight: '50vh',
          }}
        >
          {isLoading ? (
            <div style={{ padding: `${redesignSpacing.xl}px ${redesignSpacing.md}px`, textAlign: 'center', fontSize: '13px', color: redesignText.secondary }}>
              Chargement...
            </div>
          ) : filteredItems.length === 0 ? (
            <div style={{ padding: `${redesignSpacing.xl}px ${redesignSpacing.md}px`, textAlign: 'center', fontSize: '13px', color: redesignText.secondary }}>
              Aucun résultat trouvé
            </div>
          ) : (
            Object.entries(groupedItems).map(([category, categoryItems]) => (
              <div key={category} style={{ marginBottom: `${redesignSpacing.sm}px` }}>
                <div
                  style={{
                    ...redesignMonoLabelStyle,
                    fontSize: '10px',
                    letterSpacing: '0.12em',
                    color: redesignText.muted,
                    padding: `${redesignSpacing.sm}px ${redesignSpacing.md}px ${redesignSpacing.xs}px`,
                  }}
                >
                  {CATEGORY_LABELS[category as CommandPaletteItem['category']]}
                </div>
                {categoryItems.map((item) => {
                  const globalIndex = filteredItems.indexOf(item)
                  const isHighlighted = globalIndex === highlightedIndex
                  return (
                    <div
                      key={item.id}
                      data-item-index={globalIndex}
                      onClick={() => item.action()}
                      onMouseEnter={() => setHighlightedIndex(globalIndex)}
                      style={{
                        ...listItemSelectionStyle(isHighlighted),
                        padding: `${redesignSpacing.sm}px ${redesignSpacing.md}px`,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      <div
                        style={{
                          fontSize: remSize('section'),
                          color: isHighlighted ? redesignText.strong : redesignText.row,
                        }}
                      >
                        {item.label}
                      </div>
                      {item.description && (
                        <div style={{ fontSize: remSize('accent'), color: redesignText.secondary }}>{item.description}</div>
                      )}
                    </div>
                  )
                })}
              </div>
            ))
          )}
        </div>

        {/* Aide */}
        <div
          style={{
            marginTop: `${redesignSpacing.sm}px`,
            paddingTop: `${redesignSpacing.sm}px`,
            borderTop: `1px solid ${redesignHairline.standard}`,
            fontSize: '11px',
            color: redesignText.muted,
            display: 'flex',
            flexWrap: 'wrap',
            gap: `${redesignSpacing.md}px`,
            justifyContent: 'center',
          }}
        >
          <span>
            <kbd style={kbdStyle}>↑↓</kbd> Naviguer
          </span>
          <span>
            <kbd style={kbdStyle}>Enter</kbd> Sélectionner
          </span>
          <span>
            <kbd style={kbdStyle}>Esc</kbd> Fermer
          </span>
        </div>
      </div>
    </div>
  )
}

