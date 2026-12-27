/** Menu déroulant des outils qualité et validation. */
import { PHONE_REASON } from '../../utils/inactiveReasons'
import { GraphActionsDropdown } from './GraphActionsDropdown'
import type { GraphToolbarToolsRowProps } from './graphToolbarTypes'

export function GraphToolbarQualityDropdown({
  sceneBlocked,
  phone,
  validationToolsDropdownRef,
  showValidationToolsDropdown,
  setShowValidationToolsDropdown,
  renderQualityMenuItems,
}: Pick<
  GraphToolbarToolsRowProps,
  | 'sceneBlocked'
  | 'phone'
  | 'validationToolsDropdownRef'
  | 'showValidationToolsDropdown'
  | 'setShowValidationToolsDropdown'
  | 'renderQualityMenuItems'
>) {
  return (
    <GraphActionsDropdown
      blockedReason={sceneBlocked ?? (phone ? PHONE_REASON : null)}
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
