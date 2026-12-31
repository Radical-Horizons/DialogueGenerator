import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { BatchGenerateParentItem } from '../../api/batchNodeGeneration'
import { BatchGenerateFromNodesModal } from './BatchGenerateFromNodesModal'

function renderReport(item: Partial<BatchGenerateParentItem>) {
  render(
    <BatchGenerateFromNodesModal
      open
      isGenerating={false}
      progress={null}
      report={{
        items: [
          { parent_node_id: 'P1', status: 'ok', nodes: [{ id: 'A' }], suggested_connections: [], ...item },
        ],
        cancelled: false,
        started_at: '',
        finished_at: '',
        ok_count: 1,
        error_count: 0,
        skipped_count: 0,
        total_nodes_generated: 1,
      }}
      onClose={vi.fn()}
      onCancel={vi.fn()}
      onRetryFailed={vi.fn()}
    />,
  )
  return screen.getByTestId('batch-generate-report')
}

describe('BatchGenerateFromNodesModal', () => {
  it('dit les réponses restées sans suite complète sur un départ réussi', () => {
    expect(renderReport({ failed_choices_count: 2 })).toHaveTextContent(
      '2 réponses à compléter : relancer la génération depuis cette réplique',
    )
  })

  it('suivi coupé, sans rapport : pas de fenêtre vide', () => {
    render(
      <BatchGenerateFromNodesModal
        open
        isGenerating={false}
        progress={{ current: 3, total: 10, detail: 'Nœud 3/10' }}
        report={null}
        onClose={vi.fn()}
        onCancel={vi.fn()}
        onRetryFailed={vi.fn()}
      />,
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('ne dit rien quand tout est écrit', () => {
    expect(renderReport({ failed_choices_count: 0 })).not.toHaveTextContent('à compléter')
  })
})
