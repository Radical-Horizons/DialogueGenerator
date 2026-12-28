import type { Dispatch, ReactNode, RefObject, SetStateAction } from 'react'
import type { GraphLayoutSpacingMode, TextCardLayoutDirection } from '../../utils/textCardLayout'

/**
 * Props de la rangée d'outils, partagées par ses sous-composants.
 *
 * Définies ici et non dans `GraphToolbarToolsRow` : ses enfants les consomment et il les importe,
 * les héberger chez lui créerait un cycle d'import avec chacun d'eux.
 */
export interface GraphToolbarToolsRowProps {
  /** Pourquoi le graphe ne s'écrit pas : aucune scène, chargement ; `null` : il s'écrit. */
  sceneBlocked: string | null
  /** Raison d'une scène en lecture seule ; les gestes de lecture restent actifs. */
  readOnlyReason: string | null
  phone: boolean
  hasActiveDialogue: boolean
  showSearchBar: boolean
  setShowSearchBar: Dispatch<SetStateAction<boolean>>
  setHighlightedNodes: (ids: string[]) => void
  showAutoLayoutDropdown: boolean
  setShowAutoLayoutDropdown: Dispatch<SetStateAction<boolean>>
  autoLayoutDropdownRef: RefObject<HTMLDivElement>
  layoutDirection: TextCardLayoutDirection
  layoutSpacingMode: GraphLayoutSpacingMode
  setLayoutSpacingMode: (mode: GraphLayoutSpacingMode) => void
  handleAutoLayout: (direction: TextCardLayoutDirection) => void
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
