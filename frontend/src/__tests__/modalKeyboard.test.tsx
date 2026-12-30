/**
 * Clavier des fenêtres hors graphe : ÉCHAP ferme sans atteindre ce qui est dessous, TAB reste
 * dedans, le focus revient au bouton qui a ouvert. Une fenêtre qui travaille ne se ferme pas.
 */
import { useRef, useState, type ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ChangePasswordModal } from '../components/auth/ChangePasswordModal'
import { ContextSectionUsageModal } from '../components/context/ContextSectionUsageModal'
import { GddNotionSyncPreviewModal } from '../components/generation/GddNotionSyncPreviewModal'
import { GddNotionSyncProgressModal } from '../components/generation/GddNotionSyncProgressModal'
import { GddNotionSyncRestoreModal } from '../components/generation/GddNotionSyncRestoreModal'
import { TemplateABTestingModal } from '../components/generation/TemplateABTestingModal'
import { TemplateEditorModal } from '../components/generation/TemplateEditorModal'
import { TemplateSuggestionsModal } from '../components/generation/TemplateSuggestionsModal'
import { BatchGenerateFromNodesModal } from '../components/graph/BatchGenerateFromNodesModal'
import { BatchValidationReportModal } from '../components/graph/BatchValidationReportModal'
import { DropChoiceModal } from '../components/graph/DropChoiceModal'
import { GraphExportFormatDialog } from '../components/graph/GraphExportFormatDialog'
import { GraphFiltersPanel } from '../components/graph/GraphFiltersPanel'
import { JumpToNodeModal } from '../components/graph/JumpToNodeModal'
import { OutcomePickerModal } from '../components/graph/OutcomePickerModal'
import { NarrowOverlayDrawer } from '../components/layout/NarrowOverlayDrawer'
import { ReplyComparisonWindow } from '../components/scene/compare/ReplyComparisonWindow'
import { OptionsCompareDialog } from '../components/scene/slot/OptionsCompareDialog'
import { SceneDialog } from '../components/scene/SceneWindow'
import { ConfirmDialog } from '../components/shared/ConfirmDialog'
import { BatchValidationModal } from '../components/unityDialogues/BatchValidationModal'
import { CollectionFormDialog } from '../components/unityDialogues/CollectionDialogs'
import { ExportPreviewModal } from '../components/unityDialogues/ExportPreviewModal'
import { DialogueCostBreakdown } from '../components/usage/DialogueCostBreakdown'
import { useGraphStore } from '../store/graphStore'
import type { ReplyOptions } from '../store/writeSlot/model'
import type { Template } from '../types/template'

vi.mock('../api/templates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/templates')>()),
  suggestTemplatesApi: () => Promise.resolve([]),
  listAbTestsApi: () => Promise.resolve([]),
  listTemplateVersionsApi: () => Promise.resolve([]),
}))
vi.mock('../components/graph/ContextDroppingRulesEditor', () => ({ ContextDroppingRulesEditor: () => null }))
vi.mock('../api/llmUsage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/llmUsage')>()),
  getDialogueCosts: () =>
    Promise.resolve({
      dialogue_id: 'd',
      total_cost_eur: 0.01,
      node_count: 1,
      avg_cost_per_node_eur: 0.01,
      breakdown: [
        {
          node_id: 'n1',
          timestamp: '2026-03-06T10:00:00.000Z',
          model_name: 'gpt-6-luna',
          prompt_tokens: 1,
          completion_tokens: 1,
          cost_eur: 0.01,
          success: true,
          deleted: false,
        },
      ],
    }),
}))

const TEMPLATE: Template = {
  id: 't1',
  name: 'Confrontation',
  description: '',
  category: 'Général',
  icon: '📋',
  metadata: { created: '2026-08-16T10:00:00Z', modified: '2026-08-16T10:00:00Z' },
  configuration: { characters: [], locations: [], region: '', sceneType: 'Generic', instructions: '' },
}
const noop = () => {}

const REPLIES = [
  { id: 'START', title: 'Ouverture', speaker: 'Grish', line: 'Bonjour.' },
  { id: 'node-b', title: 'Suite', speaker: 'Grish', line: 'Bonsoir.' },
]
const replyOption = (line: string) => ({
  title: 'Ouverture',
  line,
  choices: [],
  instructions: '',
  costUsd: null,
  durationMs: null,
  callId: null,
  received: null,
})
const OPTIONS = {
  source: { speaker: 'Grish' },
  options: [replyOption('Bonjour.'), replyOption('Bonsoir.')],
  shown: 0,
} as unknown as ReplyOptions

type Win = (onClose: () => void) => ReactElement

const progress = (onCancel: () => void) => (
  <GddNotionSyncProgressModal
    open
    modeFull
    progress={null}
    elapsedSeconds={3}
    syncActive
    onPause={noop}
    onUnpause={noop}
    onCancel={onCancel}
  />
)
const restore = (busy: boolean): Win => (onClose) => (
  <GddNotionSyncRestoreModal
    restoreTargetId="a1"
    restoreBackupCurrent
    setRestoreBackupCurrent={noop}
    setRestoreTargetId={onClose}
    busy={busy}
    run={async () => {}}
    refreshArchives={async () => {}}
    refreshStatus={async () => {}}
  />
)
const preview = (previewLoading: boolean): Win => (onClose) => (
  <GddNotionSyncPreviewModal
    previewForFile="Personnages.json"
    previewLoading={previewLoading}
    previewError={null}
    previewData={null}
    onClose={onClose}
  />
)
const validation = (isValidating: boolean): Win => (onClose) => (
  <BatchValidationModal
    open
    titleOf={(id) => id}
    isValidating={isValidating}
    progress={isValidating ? { current: 0, total: 2 } : null}
    report={null}
    onCancel={noop}
    onClose={onClose}
    onOpenDialogue={noop}
  />
)
const exportPreview: Win = (onClose) => (
  <ExportPreviewModal isOpen mode="single" onClose={onClose} onExport={noop} />
)

const WINDOWS: [string, Win][] = [
  ['Changer mon mot de passe', (onClose) => <ChangePasswordModal isOpen onClose={onClose} />],
  ['Test Notion', preview(false)],
  ['Restaurer cette sauvegarde', restore(false)],
  ['Rapport de validation', validation(false)],
  ['Aperçu de l’export', exportPreview],
  [
    'Section d’une fiche',
    (onClose) => (
      <ContextSectionUsageModal
        open
        onClose={onClose}
        sectionTitle="Histoire"
        entityLabel="Uresaïr"
        excerpt="texte"
        generatedPlainPreview="texte"
      />
    ),
  ],
  ['Essai A/B', (onClose) => <TemplateABTestingModal isOpen templates={[TEMPLATE]} prebuiltTemplates={[]} onClose={onClose} />],
  ['Édition d’un template', (onClose) => <TemplateEditorModal isOpen template={TEMPLATE} onClose={onClose} />],
  [
    'Suggestions de templates',
    (onClose) => (
      <TemplateSuggestionsModal
        onClose={onClose}
        request={{ instructions: '', sceneType: '', characters: [], locations: [] }}
      />
    ),
  ],
  [
    'Filtres des templates (écran étroit)',
    (onClose) => (
      <NarrowOverlayDrawer open titleId="t" title="Filtrer" closeLabel="Fermer les filtres" onClose={onClose}>
        <input aria-label="Nom" />
      </NarrowOverlayDrawer>
    ),
  ],
  [
    'Confirmation',
    (onClose) => <ConfirmDialog isOpen title="Supprimer ?" message="Définitif." onConfirm={noop} onCancel={onClose} />,
  ],
  [
    'Comparer deux répliques',
    (onClose) => <ReplyComparisonWindow firstId="START" secondId="node-b" onClose={onClose} onGoTo={noop} />,
  ],
  [
    'Comparer avec…',
    (onClose) => <ReplyComparisonWindow firstId="START" secondId={null} onClose={onClose} onGoTo={noop} />,
  ],
  ['Comparer les options', (onClose) => <OptionsCompareDialog nodeId="START" reply={OPTIONS} onClose={onClose} />],
  ['Nouvelle collection', (onClose) => <CollectionFormDialog mode="create" onSubmit={async () => {}} onClose={onClose} />],
  ['Aller à un nœud', (onClose) => <JumpToNodeModal isOpen onClose={onClose} />],
  ['Filtres du graphe', (onClose) => <GraphFiltersPanel isOpen onClose={onClose} />],
  [
    'Format d’export d’image',
    (onClose) => <GraphExportFormatDialog onExportPNG={async () => {}} onExportSVG={async () => {}} onClose={onClose} />,
  ],
  ['Issue à relier', (onClose) => <OutcomePickerModal isOpen writtenOutcomes={[]} onPick={noop} onClose={onClose} />],
  ['Fil lâché dans le vide', (onClose) => <DropChoiceModal isOpen onClose={onClose} onCreateEmpty={noop} onGenerate={noop} />],
  ['Rapport de validation de la sélection', (onClose) => <BatchValidationReportModal onClose={onClose} />],
  [
    'Génération en lot',
    (onClose) => (
      <BatchGenerateFromNodesModal
        open
        isGenerating={false}
        progress={null}
        report={{ items: [], ok_count: 0, error_count: 0, total_nodes_generated: 0 } as never}
        onClose={onClose}
        onCancel={noop}
        onRetryFailed={noop}
      />
    ),
  ],
]

const WORKING: [string, Win][] = [
  ['Synchronisation GDD en cours', progress],
  ['Test Notion, lecture en cours', preview(true)],
  ['Restauration en cours', restore(true)],
  ['Validation en cours', validation(true)],
]

/** Fenêtre qui se ferme pendant le travail : sa première commande l'interromprait. */
const generatingBatch: Win = (onClose) => (
  <BatchGenerateFromNodesModal
    open
    isGenerating
    progress={{ current: 1, total: 3 } as never}
    report={null}
    onClose={onClose}
    onCancel={noop}
    onRetryFailed={noop}
  />
)

/** `vanishing` : le bouton disparaît à l'ouverture, comme l'entrée d'un menu. */
function Host({ win, onClosed, vanishing = false }: { win: Win; onClosed: () => void; vanishing?: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <QueryClientProvider client={new QueryClient()}>
      {!(vanishing && open) && (
        <button type="button" onClick={() => setOpen(true)}>
          Ouvrir
        </button>
      )}
      {open &&
        win(() => {
          setOpen(false)
          onClosed()
        })}
      <button type="button">Après</button>
    </QueryClientProvider>
  )
}

const behind = vi.fn()
const modal = () => document.querySelector<HTMLElement>('[aria-modal="true"]')
const focusable = (root: HTMLElement) =>
  Array.from(
    root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  )

async function openWindow(win: Win, vanishing = false) {
  const onClosed = vi.fn()
  render(<Host win={win} onClosed={onClosed} vanishing={vanishing} />)
  const opener = screen.getByRole('button', { name: 'Ouvrir' })
  opener.focus()
  await act(async () => {
    fireEvent.click(opener)
  })
  return { opener, onClosed }
}

function press(key: string, shiftKey = false) {
  return fireEvent.keyDown(document.activeElement ?? document.body, { key, shiftKey })
}

describe('clavier des fenêtres', () => {
  beforeEach(() => {
    behind.mockClear()
    useGraphStore.setState({ document: { schemaVersion: '1.1.0', nodes: REPLIES } as never })
    window.addEventListener('keydown', behind)
  })
  afterEach(() => {
    window.removeEventListener('keydown', behind)
    cleanup()
  })

  it.each(WINDOWS)('%s : ÉCHAP ferme seulement elle, le focus revient au bouton', async (_name, win) => {
    const { opener, onClosed } = await openWindow(win)
    expect(modal()).toContainElement(document.activeElement as HTMLElement)
    press('Escape')
    expect(onClosed).toHaveBeenCalledTimes(1)
    expect(behind).not.toHaveBeenCalled()
    expect(modal()).toBeNull()
    expect(opener).toHaveFocus()
  })

  it.each([...WINDOWS, ...WORKING])('%s : TAB et MAJ+TAB restent dedans', async (_name, win) => {
    await openWindow(win)
    const root = modal()!
    const items = focusable(root)
    if (items.length === 0) {
      expect(press('Tab')).toBe(false)
      return
    }
    items[items.length - 1].focus()
    press('Tab')
    expect(items[0]).toHaveFocus()
    press('Tab', true)
    expect(items[items.length - 1]).toHaveFocus()
    act(() => (document.activeElement as HTMLElement).blur())
    press('Tab')
    expect(items[0]).toHaveFocus()
  })

  it('Génération en lot en cours : le focus va à la fenêtre, jamais à « Annuler »', async () => {
    const { opener } = await openWindow(generatingBatch)
    expect(modal()).toHaveFocus()
    press('Escape')
    expect(opener).toHaveFocus()
  })

  it.each(WINDOWS)('%s : bouton d’ouverture disparu, le focus va au titre de la page', async (_name, win) => {
    const title = document.body.appendChild(document.createElement('h1'))
    const { opener } = await openWindow(win, true)
    expect(opener.isConnected).toBe(false)
    press('Escape')
    await act(async () => {})
    expect(title).toHaveFocus()
    title.remove()
  })

  it.each(WORKING)('%s : ÉCHAP ne ferme pas et n’atteint rien dessous', async (_name, win) => {
    const { onClosed } = await openWindow(win)
    press('Escape')
    expect(onClosed).not.toHaveBeenCalled()
    expect(behind).not.toHaveBeenCalled()
    expect(modal()).not.toBeNull()
  })

  it('validation finie : « Interrompre » disparaît avec le focus, qui reste dans la fenêtre', async () => {
    const { rerender } = render(validation(true)(noop))
    act(() => screen.getByRole('button', { name: /Interrompre|Annuler/ }).focus())
    rerender(validation(false)(noop))
    await waitFor(() => expect(modal()).toHaveFocus())
  })

  it('synchro en cours : le focus va à la fenêtre, pas à « Pause »', async () => {
    await openWindow(progress)
    expect(modal()).toHaveFocus()
  })

  it('détail d’un coût ouvert dans une fenêtre : ÉCHAP ferme le détail, puis la fenêtre', async () => {
    const onClosed = vi.fn()
    function Costs({ onClose }: { onClose: () => void }) {
      const trigger = useRef(document.activeElement as HTMLElement)
      return (
        <SceneDialog title="Coûts" trigger={trigger} onClose={onClose}>
          <DialogueCostBreakdown dialogueId="d" />
        </SceneDialog>
      )
    }
    render(<Host win={(onClose) => <Costs onClose={onClose} />} onClosed={onClosed} />)
    const opener = screen.getByRole('button', { name: 'Ouvrir' })
    opener.focus()
    fireEvent.click(opener)
    const bar = await screen.findByRole('button', { name: /^Réplique / })
    act(() => bar.focus())
    fireEvent.click(bar)
    await waitFor(() => expect(screen.getByTestId('dcb-tooltip')).toBeInTheDocument())

    press('Escape')
    expect(screen.queryByTestId('dcb-tooltip')).toBeNull()
    expect(onClosed).not.toHaveBeenCalled()
    expect(bar).toHaveFocus()

    press('Escape')
    expect(onClosed).toHaveBeenCalledTimes(1)
    expect(opener).toHaveFocus()
    expect(behind).not.toHaveBeenCalled()
  })
})
