/**
 * Inventaire des actions inactives (story 11.3) : chaque contrôle dit sa raison par `InactiveAction`,
 * une raison par cause, et un clic n'exécute rien. Les contrôles d'un écran déjà monté par un test
 * voisin (tiroirs, renommage, synchronisation, menu de carte) y sont vérifiés.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import * as graphAPI from '../../api/graph'
import type { DialogueCollection } from '../../api/collections'
import { useGraphStore } from '../../store/graphStore'
import { useSceneGenerationSettingsStore } from '../../store/sceneGenerationSettingsStore'
import { expectInactive } from '../../testFixtures/inactiveAction'
import type { FlagDefinition } from '../../types/flags'
import { DEFAULT_DOWNLOAD_EXPORT_OPTIONS } from '../../utils/downloadExportOptions'
import { computeOptionDiagnostics } from '../../utils/generationOptionDiagnostics'
import { EMPTY_SCENE_REASON } from '../../utils/inactiveReasons'
import { defaultSceneGenerationSettings } from '../../utils/sceneGenerationSettings'
import { ABTestForm } from '../generation/ABTestForm'
import { ContextFieldRow } from '../generation/ContextFieldRow'
import { FlagCatalogPicker } from '../generation/flags/FlagCatalogPicker'
import { GddNotebooklmExportBlock } from '../generation/GddNotebooklmExportBlock'
import { GenerationOptionsColumns } from '../generation/GenerationOptionsColumns'
import { FlowSimulationPanel } from '../graph/FlowSimulationPanel'
import { GraphAiSlopPanel } from '../graph/GraphAiSlopPanel'
import { GraphContextDroppingCaseList } from '../graph/GraphContextDroppingCaseList'
import { GraphContextDroppingPanel } from '../graph/GraphContextDroppingPanel'
import { GraphQualityLlmPanel } from '../graph/GraphQualityLlmPanel'
import { SceneHomeSelectionBar } from '../scene/shell/SceneHomeSelectionBar'
import { SceneGenerationSettings } from '../settings/SceneGenerationSettings'
import { DownloadExportOptionsPanel } from '../unityDialogues/DownloadExportOptionsPanel'

vi.mock('../../api/graph', () => ({
  simulateFlow: vi.fn(),
  detectAiSlop: vi.fn(),
  detectContextDropping: vi.fn(),
  evaluateDialogueQuality: vi.fn(),
}))
vi.mock('../../api/config', () => ({ getDefaultSystemPrompt: vi.fn(() => new Promise(() => {})) }))

const run = vi.fn()
const noop = () => undefined

const abTest = (patch: Partial<Parameters<typeof ABTestForm>[0]['settings']>) => (
  <ABTestForm
    settings={{
      templateAId: 'a',
      templateBId: 'b',
      generationsPerTemplate: 1,
      maxDepth: 1,
      winnerMode: 'score',
      ...patch,
    }}
    options={[]}
    busy={false}
    error={null}
    onChange={noop}
    onLaunch={run}
  />
)

const selectionBar = (patch: { busy?: boolean; collections?: DialogueCollection[] | null }) => (
  <SceneHomeSelectionBar
    collectionsSettled
    count={2}
    allSelected={false}
    collections={[]}
    busy={false}
    addingToCollection={false}
    onToggleSelectAll={noop}
    onValidate={run}
    onPreview={run}
    onExport={run}
    onAddToCollection={run}
    onClear={noop}
    {...patch}
  />
)

const variants = (reason: string) => (
  <GenerationOptionsColumns
    diagnostics={[computeOptionDiagnostics(JSON.stringify([{ speaker: 'Grish', line: 'Non.', choices: [] }]), [])]}
    retainedIndex={0}
    variantReason={reason}
    onRetain={noop}
    onKeep={noop}
    onEdit={noop}
    onVariant={run}
  />
)

const TWO_TEMPLATES = 'Choisir deux templates différents.'
const BUSY = 'Une vérification ou un export est en cours.'
const SYNC = 'Synchronisation en cours.'
const button = (name: string) => () => screen.getByRole('button', { name })

const CASES: Array<[label: string, view: ReactElement, control: () => HTMLElement, reason: string]> = [
  ['Vérifier les chemins', <FlowSimulationPanel onClose={noop} />, button('Vérifier les chemins'), EMPTY_SCENE_REASON],
  ['Tics d’écriture IA : Chercher', <GraphAiSlopPanel onClose={noop} />, button('Chercher'), EMPTY_SCENE_REASON],
  ['Fiches non utilisées : Chercher', <GraphContextDroppingPanel onClose={noop} />, button('Chercher'), EMPTY_SCENE_REASON],
  ['Évaluer la qualité', <GraphQualityLlmPanel onClose={noop} />, button('Évaluer la qualité'), EMPTY_SCENE_REASON],
  [
    'Cas sans réplique',
    <GraphContextDroppingCaseList
      cases={[{ kind: 'context_dropping', node_id: null, context_label: 'Forge', message: '', suggestion: '', severity: 'warning' } as never]}
      onJumpCase={run}
    />,
    () => screen.getByTestId('graph-context-dropping-jump'),
    'Cas général : aucune réplique liée.',
  ],
  ['Essai A/B sans template', abTest({ templateBId: '' }), button('Lancer'), TWO_TEMPLATES],
  ['Essai A/B, templates identiques', abTest({ templateBId: 'a' }), button('Lancer'), TWO_TEMPLATES],
  ["Essai A/B, nombre d'essais", abTest({ generationsPerTemplate: 6 }), button('Lancer'), "Nombre d'essais : 1 à 5."],
  ['Essai A/B, profondeur', abTest({ maxDepth: 0 }), button('Lancer'), 'Profondeur : 1 à 4.'],
  ['Vérifier des scènes', selectionBar({ busy: true }), button("Vérifier l'export Unity"), BUSY],
  ["Aperçu de l'export", selectionBar({ busy: true }), button("Aperçu de l'export"), BUSY],
  ['Exporter des scènes', selectionBar({ busy: true }), button('Exporter'), BUSY],
  [
    'Ajouter sans collection',
    selectionBar({ collections: [] }),
    () => screen.getByRole('combobox'),
    'Aucune collection : en créer une depuis le filtre Collection.',
  ],
  ['Collections illisibles', selectionBar({ collections: null }), () => screen.getByRole('combobox'), 'Collections illisibles : recharger la page.'],
  [
    'Compression ZIP',
    <DownloadExportOptionsPanel options={{ ...DEFAULT_DOWNLOAD_EXPORT_OPTIONS, batchFormat: 'individual' }} onChange={run} />,
    () => screen.getByTestId('download-option-zip-compression'),
    "Réservé à l'archive ZIP.",
  ],
  [
    'Flag non pris en charge',
    <FlagCatalogPicker flags={[{ id: 'FLAG_DATE', label: 'Date', type: 'string', semanticType: 'date', tags: [] } as unknown as FlagDefinition]} onAdd={run} />,
    button('Ajouter'),
    'Type de flag non pris en charge (vrai/faux, compteur ou états seulement).',
  ],
  [
    'Champ essentiel',
    <ContextFieldRow
      node={{ path: 'Nom', label: 'Nom', children: [], fieldInfo: { path: 'Nom', label: 'Nom', type: 'string', frequency: 1, is_essential: true } } as never}
      lockEssential
      selectedFields={[]}
      suggestedFields={[]}
      expandedPaths={new Set()}
      onExpand={run}
      onToggle={run}
    />,
    () => screen.getByRole('checkbox'),
    'Champ essentiel (toujours sélectionné)',
  ],
  ['Variante, fenêtre des options', variants('Budget mensuel atteint.'), button('Variante'), 'Budget mensuel atteint.'],
  ['Export NotebookLM complet', <GddNotebooklmExportBlock disabled reason={SYNC} />, button('Télécharger tout le GDD local (.zip)'), SYNC],
  ['Export NotebookLM du périmètre', <GddNotebooklmExportBlock disabled reason={SYNC} />, button('Télécharger les bases synchronisées (.zip)'), SYNC],
]

describe('Actions inactives : la raison sur place', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useGraphStore.setState({ nodes: [], edges: [] })
  })

  it.each(CASES)('%s', (_label, view, control, reason) => {
    render(view)
    expectInactive(control(), reason)
    expect(run).not.toHaveBeenCalled()
    for (const call of Object.values(graphAPI)) expect(call).not.toHaveBeenCalled()
  })

  it('« Rétablir » des deux textes : déjà la valeur par défaut', () => {
    useSceneGenerationSettingsStore.setState({ settings: defaultSceneGenerationSettings() })
    render(<SceneGenerationSettings />)
    const buttons = screen.getAllByRole('button', { name: 'Rétablir' })
    expect(buttons).toHaveLength(2)
    for (const restore of buttons) expectInactive(restore, 'Déjà la valeur par défaut.')
  })
})
