/**
 * Réglages › Modèles et budget (story 20.27) : modèle par défaut, budget, génération des scènes
 * (lot C), organisation du prompt et prévisualisation, Prompts, Usage IA, Logs. Panneaux repris
 * de l'ancienne modale Options.
 */
import { useCallback, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useContextConfigStore } from '../../store/contextConfigStore'
import { useContextStore } from '../../store/contextStore'
import * as unityDialoguesAPI from '../../api/unityDialogues'
import { ModelSelector } from '../generation/ModelSelector'
import { PromptsTab } from '../generation/PromptsTab'
import { ErrorBoundary } from '../shared/ErrorBoundary'
import { StyledSelect } from '../shared/StyledSelect'
import { InfoIcon } from '../shared/Tooltip'
import { UsageDashboard } from '../usage/UsageDashboard'
import { GenerationLogsPanel } from '../usage/GenerationLogsPanel'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import {
  redesignControl,
  redesignFont,
  redesignMonoLabelStyle,
  redesignRadius,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { BudgetSettings } from './BudgetSettings'
import { SettingsBlock } from './SettingsBlock'
import { SceneGenerationSettings } from './SceneGenerationSettings'
import { settingsOutlineButton } from './settingsStyles'
import type { SettingsSaveState } from './settingsModel'

const fieldStyle: React.CSSProperties = {
  width: '100%',
  padding: `${redesignSpacing.sm}px ${redesignSpacing.md}px`,
  border: `1px solid ${redesignControl.inputBorder}`,
  borderRadius: redesignRadius.control,
  backgroundColor: redesignSurface.base,
  color: redesignText.strong,
}

export function SettingsModelsSection({
  onSaveStateChange,
}: {
  onSaveStateChange: (state: SettingsSaveState) => void
}) {
  return (
    <>
      <SettingsBlock
        id="model"
        title="MODÈLE PAR DÉFAUT"
        hint="Celui de MODÈLE dans la barre d'état des scènes et des générations. Il s'applique aussitôt."
      >
        <label htmlFor="model-select" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
          Modèle par défaut
        </label>
        <div style={{ maxWidth: 420 }}>
          <ModelSelector style={{ minHeight: 32 }} />
        </div>
      </SettingsBlock>
      <SettingsBlock id="budget" title="BUDGET LLM">
        <div style={{ maxWidth: 520 }}>
          <BudgetSettings onSaveStateChange={onSaveStateChange} />
        </div>
      </SettingsBlock>
      <SettingsBlock
        id="scene-generation"
        title="GÉNÉRATION DES SCÈNES"
        hint="Suite, test, lot et régénération d'une scène lisent ces réglages. La page Générer garde les siens."
      >
        <SceneGenerationSettings onSaveStateChange={onSaveStateChange} />
      </SettingsBlock>
      <SettingsBlock id="organization" title="ORGANISATION DU PROMPT">
        <PromptOrganization />
      </SettingsBlock>
      <SettingsBlock id="prompts" title="PROMPTS">
        <PromptsTab />
      </SettingsBlock>
      <SettingsBlock id="usage" title="USAGE IA">
        <UsageDashboard />
      </SettingsBlock>
      <SettingsBlock id="logs" title="LOGS DE GÉNÉRATION">
        <GenerationLogs />
      </SettingsBlock>
    </>
  )
}

/** Mode d'organisation (persisté par `contextConfigStore`) et prévisualisation du contexte. */
function PromptOrganization() {
  const organization = useContextConfigStore((s) => s.organization)
  const setOrganization = useContextConfigStore((s) => s.setOrganization)
  const getPreview = useContextConfigStore((s) => s.getPreview)
  const [previewText, setPreviewText] = useState('')
  const [previewTokens, setPreviewTokens] = useState(0)
  const [isLoadingPreview, setIsLoadingPreview] = useState(false)

  const handlePreview = useCallback(async () => {
    setIsLoadingPreview(true)
    try {
      const { selections } = useContextStore.getState()
      const both = (full: unknown, excerpt: unknown): string[] => [
        ...(Array.isArray(full) ? full : []),
        ...(Array.isArray(excerpt) ? excerpt : []),
      ]
      const selectedElements: Record<string, string[]> = {
        characters: both(selections.characters_full, selections.characters_excerpt),
        locations: both(selections.locations_full, selections.locations_excerpt),
        items: both(selections.items_full, selections.items_excerpt),
        species: both(selections.species_full, selections.species_excerpt),
        communities: both(selections.communities_full, selections.communities_excerpt),
      }
      const response = await getPreview(selectedElements, '', 70000)
      setPreviewText(response.preview)
      setPreviewTokens(response.tokens)
    } catch (err) {
      console.error('Erreur lors de la prévisualisation:', err)
    } finally {
      setIsLoadingPreview(false)
    }
  }, [getPreview])

  return (
    <div>
      <div style={{ marginBottom: redesignSpacing.lg }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: redesignSpacing.xs, marginBottom: redesignSpacing.sm }}>
          <label htmlFor="prompt-organization" style={{ ...redesignMonoLabelStyle, fontSize: '10px', color: redesignText.label }}>
            Mode d&apos;organisation
          </label>
          <InfoIcon
            content={
              <div>
                <div style={{ marginBottom: '0.5rem', fontWeight: 'bold' }}>Modes d'Organisation</div>
                <div style={{ fontSize: remSize('body') }}>
                  <p style={{ margin: '0.25rem 0' }}><strong>Par défaut :</strong> Ordre linéaire selon la configuration</p>
                  <p style={{ margin: '0.25rem 0' }}><strong>Narratif :</strong> Groupement logique (Identité → Caractérisation → Voix → Background → Mécaniques)</p>
                  <p style={{ margin: '0.25rem 0' }}><strong>Minimal :</strong> Seulement les champs essentiels pour la génération</p>
                </div>
                <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: `1px solid ${theme.border.primary}`, fontSize: remSize('body') }}>
                  <strong>Conseil :</strong> Le mode "Narratif" améliore la compréhension du LLM en organisant logiquement les informations.
                </div>
              </div>
            }
            position="right"
          />
        </div>
        <StyledSelect
          id="prompt-organization"
          value={organization}
          onChange={(e) => setOrganization(e.target.value as 'default' | 'narrative' | 'minimal')}
          style={fieldStyle}
          wrapperStyle={{ maxWidth: 420 }}
        >
          <option value="default">Par défaut (ordre de la config)</option>
          <option value="narrative">Narratif (groupé par pertinence)</option>
          <option value="minimal">Minimal (seulement l'essentiel)</option>
        </StyledSelect>
      </div>

      <div style={{ marginBottom: redesignSpacing.lg, display: 'flex', alignItems: 'center', gap: redesignSpacing.sm }}>
        <button
          type="button"
          onClick={() => void handlePreview()}
          disabled={isLoadingPreview}
          style={{
            ...settingsOutlineButton,
            cursor: isLoadingPreview ? 'not-allowed' : 'pointer',
            opacity: isLoadingPreview ? 0.6 : 1,
          }}
        >
          {isLoadingPreview ? 'Chargement…' : 'Prévisualiser le contexte'}
        </button>
        <InfoIcon
          content={
            <div>
              <div style={{ marginBottom: '0.5rem', fontWeight: 'bold' }}>Conseils</div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: remSize('body') }}>
                <li style={{ marginBottom: '0.25rem' }}>Utilisez "Détecter automatiquement" (Notion et GDD) pour découvrir tous les champs disponibles</li>
                <li style={{ marginBottom: '0.25rem' }}>Les champs suggérés sont particulièrement pertinents pour le type de génération</li>
                <li>Utilisez la prévisualisation pour vérifier le contexte avant de générer</li>
              </ul>
            </div>
          }
          position="right"
        />
      </div>

      {previewText && (
        <div>
          <div style={{ marginBottom: redesignSpacing.sm, color: redesignText.label, fontSize: '10px', ...redesignMonoLabelStyle }}>
            Tokens estimés <span data-testid="settings-preview-tokens">{previewTokens}</span>
          </div>
          <pre
            style={{
              padding: redesignSpacing.md,
              backgroundColor: redesignSurface.base,
              border: `1px solid ${redesignControl.border}`,
              borderRadius: redesignRadius.control,
              overflow: 'auto',
              maxHeight: '400px',
              fontFamily: redesignFont.mono,
              fontSize: remSize('small'),
              color: redesignText.body,
              whiteSpace: 'pre-wrap',
            }}
          >
            {previewText}
          </pre>
        </div>
      )}
    </div>
  )
}

/** Logs de génération (US 1-15) : un dialogue choisi, puis liste + détail, export JSON/CSV. */
function GenerationLogs() {
  const [selectedDialogueId, setSelectedDialogueId] = useState<string>('')
  const { data, isLoading } = useQuery({
    queryKey: ['unity-dialogues-list'],
    queryFn: () => unityDialoguesAPI.listUnityDialogues(),
    staleTime: 30_000,
  })
  const dialogues = data?.dialogues ?? []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', minHeight: 120 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <label htmlFor="logs-dialogue-select" style={{ color: theme.text.secondary, fontSize: remSize('accent') }}>
          Dialogue :
        </label>
        <StyledSelect
          id="logs-dialogue-select"
          value={selectedDialogueId}
          onChange={(e) => setSelectedDialogueId(e.target.value)}
          disabled={isLoading}
          style={{
            padding: '0.5rem 0.75rem',
            border: `1px solid ${theme.border.primary}`,
            borderRadius: '6px',
            backgroundColor: theme.input.background,
            color: theme.input.color,
            minWidth: 220,
          }}
          wrapperStyle={{ width: 'auto', maxWidth: '100%' }}
        >
          <option value="">— Choisir un dialogue —</option>
          {dialogues.map((d) => (
            <option key={d.filename} value={d.filename}>
              {d.title ?? d.filename}
            </option>
          ))}
        </StyledSelect>
      </div>
      {selectedDialogueId ? (
        <ErrorBoundary
          fallback={
            <div style={{ padding: '1rem', color: theme.state.error.color, border: `1px solid ${theme.border.primary}`, borderRadius: 8 }}>
              Erreur lors du chargement des logs.
            </div>
          }
        >
          <GenerationLogsPanel dialogueId={selectedDialogueId} />
        </ErrorBoundary>
      ) : (
        <div style={{ color: theme.text.secondary, fontSize: remSize('body') }}>
          Sélectionnez un dialogue pour afficher les logs de génération (prompts, réponses, coûts).
        </div>
      )}
    </div>
  )
}
