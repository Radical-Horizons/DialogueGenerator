/** Fenêtre des essais A/B de templates (Story 6.7). */
import { useMemo, useState } from 'react'
import { redesignSpacing } from '../../theme/redesignTokens'
import type { PrebuiltTemplate, Template } from '../../types/template'
import { prebuiltAbTestId } from '../../utils/abTestCharts'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { RetryNotice } from '../shared/RetryNotice'
import { ABTestForm } from './ABTestForm'
import { ABTestHistory } from './ABTestHistory'
import { ABTestResultPanel } from './ABTestResultPanel'
import type { TemplateOption } from './TemplateOptions'
import { TemplateWindow } from './TemplateWindow'
import { useTemplateWindowStyles } from './templateWindowStyles'
import { useAbTests, type ABTestSettings } from './useAbTests'

export interface TemplateABTestingModalProps {
  isOpen: boolean
  onClose: () => void
  templates: Template[]
  prebuiltTemplates: PrebuiltTemplate[]
}

export function TemplateABTestingModal({
  isOpen,
  onClose,
  templates,
  prebuiltTemplates,
}: TemplateABTestingModalProps) {
  const { isNarrow, buttonStyle } = useTemplateWindowStyles()
  // Tenus ici et non dans les blocs : fermer la fenêtre garde le réglage pour la prochaine ouverture.
  const [settings, setSettings] = useState<ABTestSettings>({
    templateAId: '',
    templateBId: '',
    generationsPerTemplate: 3,
    maxDepth: 2,
    winnerMode: 'score',
  })
  const [evolutionId, setEvolutionId] = useState('')
  const tests = useAbTests(isOpen)

  const options: TemplateOption[] = useMemo(
    () => [
      ...templates.map((item) => ({ id: item.id, name: item.name })),
      ...prebuiltTemplates.map((item) => ({
        id: prebuiltAbTestId(item.id),
        name: `${item.name} (fourni)`,
      })),
    ],
    [templates, prebuiltTemplates],
  )

  if (!isOpen) {
    return null
  }

  return (
    <ModalFocusTrap onClose={onClose}>
      <TemplateWindow
        testId="template-ab-test-modal"
        title="Essai A/B"
        maxWidth={1100}
        onClose={onClose}
        action={
          <button type="button" onClick={onClose} style={buttonStyle}>
            Fermer
          </button>
        }
      >
        <div style={{ display: 'flex', flexDirection: isNarrow ? 'column' : 'row', gap: redesignSpacing.xl }}>
          <div style={{ flex: isNarrow ? 'none' : '1 1 280px', minWidth: 0 }}>
            <ABTestForm
              settings={settings}
              options={options}
              busy={tests.busy}
              error={tests.error}
              onChange={(patch) => setSettings((current) => ({ ...current, ...patch }))}
              onLaunch={() => void tests.launch(settings)}
            />
            {tests.historyError && (
              <RetryNotice
                testId="ab-test-history-error"
                message={tests.historyError}
                onRetry={() => void tests.loadHistory()}
                style={{ marginTop: redesignSpacing.md }}
              />
            )}
            <ABTestHistory
              history={tests.history}
              options={options}
              evolutionId={evolutionId}
              onEvolution={setEvolutionId}
              onOpen={(testId) => void tests.open(testId)}
            />
          </div>
          <div style={{ flex: isNarrow ? 'none' : '2 1 460px', minWidth: 0 }}>
            <ABTestResultPanel tests={tests} />
          </div>
        </div>
      </TemplateWindow>
    </ModalFocusTrap>
  )
}
