/**
 * Modal plein écran A/B testing de templates (Story 6.7).
 * Invité (story 20.27 lot B) : historique, résultats et arbres se lisent ; ni « Lancer », ni
 * « Relancer », ni pouces, ni « Garder comme scène » (écritures refusées par le serveur).
 */
import { useMemo, useState } from 'react'
import { theme } from '../../theme'
import { layer } from '../../theme/layers'
import {
  redesignBackdrop,
  redesignControl,
  redesignRadius,
  redesignSpacing,
  redesignSurface,
} from '../../theme/redesignTokens'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import type { PrebuiltTemplate, Template } from '../../types/template'
import { prebuiltAbTestId } from '../../utils/abTestCharts'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { ABTestForm } from './ABTestForm'
import { ABTestHistory } from './ABTestHistory'
import { ABTestResultPanel } from './ABTestResultPanel'
import { useAbTestChrome } from './abTestChrome'
import type { TemplateOption } from './TemplateOptions'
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
  const readOnly = useAuthStore(selectIsGuest)
  const { isNarrow, type, buttonStyle } = useAbTestChrome()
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
        name: `${item.name} (pré-built)`,
      })),
    ],
    [templates, prebuiltTemplates],
  )

  if (!isOpen) {
    return null
  }

  return (
    <ModalFocusTrap onClose={onClose}>
      <div
        data-testid="template-ab-test-modal"
        role="dialog"
        aria-modal="true"
        aria-label="A/B tester templates"
        style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: redesignBackdrop.a70,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          paddingTop: '5vh',
          paddingBottom: '5vh',
          overflowY: 'auto',
          boxSizing: 'border-box',
          zIndex: layer.modal,
        }}
        onClick={onClose}
      >
        <div
          style={{
            backgroundColor: redesignSurface.panel,
            border: `1px solid ${redesignControl.border}`,
            borderRadius: redesignRadius.frame,
            width: '90%',
            maxWidth: '1200px',
            maxHeight: 'min(90vh, calc(100vh - 10vh))',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
          onClick={(event) => event.stopPropagation()}
        >
          <div
            style={{
              padding: `${redesignSpacing.md}px ${redesignSpacing.lg}px`,
              borderBottom: `1px solid ${theme.border.secondary}`,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.75rem',
            }}
          >
              <h2 style={{ margin: 0, fontSize: `${type.titleFontRem}rem`, color: theme.text.primary }}>
              A/B tester
            </h2>
            <button type="button" onClick={onClose} style={buttonStyle}>
              Fermer
            </button>
          </div>

          <div
            style={{
              padding: `${redesignSpacing.md}px ${redesignSpacing.lg}px`,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: isNarrow ? 'column' : 'row',
              gap: `${redesignSpacing.lg}px`,
            }}
          >
            <div style={{ flex: '1 1 320px', minWidth: 0 }}>
              <ABTestForm
                settings={settings}
                options={options}
                busy={tests.busy}
                readOnly={readOnly}
                error={tests.error}
                onChange={(patch) => setSettings((current) => ({ ...current, ...patch }))}
                onLaunch={() => void tests.launch(settings)}
              />
              <ABTestHistory
                history={tests.history}
                options={options}
                evolutionId={evolutionId}
                onEvolution={setEvolutionId}
                onOpen={(testId) => void tests.open(testId)}
              />
            </div>
            <div style={{ flex: '2 1 480px', minWidth: 0 }}>
              <ABTestResultPanel tests={tests} readOnly={readOnly} />
            </div>
          </div>
        </div>
      </div>
    </ModalFocusTrap>
  )
}
