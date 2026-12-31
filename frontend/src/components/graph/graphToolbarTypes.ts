import type { Dispatch, ReactNode, RefObject, SetStateAction } from 'react'
import type { GraphLayoutSpacingMode, TextCardLayoutDirection } from '../../utils/textCardLayout'

/** « Disposer ▾ ». */
export interface GraphToolbarLayoutProps {
  /** Pourquoi le graphe ne se dispose pas ; `null` : il se dispose. */
  blockedReason: string | null
  showAutoLayoutDropdown: boolean
  setShowAutoLayoutDropdown: Dispatch<SetStateAction<boolean>>
  autoLayoutDropdownRef: RefObject<HTMLDivElement>
  layoutDirection: TextCardLayoutDirection
  layoutSpacingMode: GraphLayoutSpacingMode
  setLayoutSpacingMode: (mode: GraphLayoutSpacingMode) => void
  handleAutoLayout: (direction: TextCardLayoutDirection) => void
}

/** Outils de lecture. Défini hors de `GraphToolbarToolsRow`, que ses enfants importeraient en cycle. */
export interface GraphToolbarToolsRowProps {
  /** Aucune scène ou chargement ; `null` : les outils servent. */
  sceneBlocked: string | null
  hasActiveDialogue: boolean
  /** Faux : ses entrées sont dans Actions ▾ (barre étroite, téléphone) ou n'existent pas (invité). */
  showQuality: boolean
  /** Faux : l'entrée est dans Actions ▾. */
  showSearch: boolean
  showSearchBar: boolean
  toggleSearch: () => void
  showValidationToolsDropdown: boolean
  setShowValidationToolsDropdown: Dispatch<SetStateAction<boolean>>
  validationToolsDropdownRef: RefObject<HTMLDivElement>
  renderQualityMenuItems: () => ReactNode
  showShortcutsTooltip: boolean
  setShowShortcutsTooltip: Dispatch<SetStateAction<boolean>>
}
