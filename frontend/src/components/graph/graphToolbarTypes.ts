import type { Dispatch, ReactNode, RefObject, SetStateAction } from 'react'

/**
 * Props de la rangée d'outils, partagées par ses sous-composants.
 *
 * Définies ici et non dans `GraphToolbarToolsRow` : ses enfants les consomment et il les importe,
 * les héberger chez lui créerait un cycle d'import avec chacun d'eux.
 */
export interface GraphToolbarToolsRowProps {
  canEditGraph: boolean
  hasActiveDialogue: boolean
  showSearchBar: boolean
  setShowSearchBar: Dispatch<SetStateAction<boolean>>
  setHighlightedNodes: (ids: string[]) => void
  showAutoLayoutDropdown: boolean
  setShowAutoLayoutDropdown: Dispatch<SetStateAction<boolean>>
  autoLayoutDropdownRef: RefObject<HTMLDivElement>
  layoutDirection: 'TB' | 'LR' | 'BT' | 'RL'
  layoutSpacingMode: 'compact' | 'normal' | 'large'
  setLayoutSpacingMode: (mode: 'compact' | 'normal' | 'large') => void
  handleAutoLayout: (direction: 'TB' | 'LR' | 'BT' | 'RL') => void | Promise<void>
  showValidationToolsDropdown: boolean
  setShowValidationToolsDropdown: Dispatch<SetStateAction<boolean>>
  validationToolsDropdownRef: RefObject<HTMLDivElement>
  renderQualityMenuItems: () => ReactNode
  showShortcutsTooltip: boolean
  setShowShortcutsTooltip: Dispatch<SetStateAction<boolean>>
  selectedNodeId: string | null
  /** « Jouer » : ouvre la vue Jouer de la scène. */
  onOpenPlayView: () => void
}
