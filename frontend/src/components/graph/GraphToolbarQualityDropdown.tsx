/** Menu déroulant des outils qualité et validation. */
import { GraphActionsDropdown } from './GraphActionsDropdown'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'

export function GraphToolbarQualityDropdown({
  canEditGraph,
  validationToolsDropdownRef,
  showValidationToolsDropdown,
  setShowValidationToolsDropdown,
  renderQualityMenuItems,
}: Pick<
  GraphToolbarToolsRowProps,
  | 'canEditGraph'
  | 'validationToolsDropdownRef'
  | 'showValidationToolsDropdown'
  | 'setShowValidationToolsDropdown'
  | 'renderQualityMenuItems'
>) {
  return (
    <GraphActionsDropdown
      enabled={canEditGraph}
      actionsDropdownRef={validationToolsDropdownRef}
      showActionsDropdown={showValidationToolsDropdown}
      setShowActionsDropdown={setShowValidationToolsDropdown}
      renderMenuItems={renderQualityMenuItems}
      dropdownLabel="Qualités"
      dropdownTestId="btn-quality-dropdown"
      dropdownTitle="Outils qualité et validation du dialogue"
    />
  )
}
