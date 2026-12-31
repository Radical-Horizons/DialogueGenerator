/** Menu déroulant des outils qualité et validation. */
import { GraphActionsDropdown } from './GraphActionsDropdown'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'

export function GraphToolbarQualityDropdown({
  sceneBlocked,
  validationToolsDropdownRef,
  showValidationToolsDropdown,
  setShowValidationToolsDropdown,
  renderQualityMenuItems,
}: Pick<
  GraphToolbarToolsRowProps,
  | 'sceneBlocked'
  | 'validationToolsDropdownRef'
  | 'showValidationToolsDropdown'
  | 'setShowValidationToolsDropdown'
  | 'renderQualityMenuItems'
>) {
  return (
    <GraphActionsDropdown
      blockedReason={sceneBlocked}
      actionsDropdownRef={validationToolsDropdownRef}
      showActionsDropdown={showValidationToolsDropdown}
      setShowActionsDropdown={setShowValidationToolsDropdown}
      renderMenuItems={renderQualityMenuItems}
      dropdownLabel="Qualités"
      dropdownTestId="btn-quality-dropdown"
      dropdownTitle="Outils de qualité et de validation de la scène"
      fixedMenu
    />
  )
}
