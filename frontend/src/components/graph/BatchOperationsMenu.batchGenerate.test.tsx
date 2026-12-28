/**
 * Tests menu batch — CTA génération FR88.
 */
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BatchOperationsMenu } from './BatchOperationsMenu'
import { useGraphStore } from '../../store/graphStore'
import { useReplyComparisonStore } from '../../store/replyComparisonStore'

describe('BatchOperationsMenu generate CTA', () => {
  it('shows generate button and calls handler when ≥2 selected', () => {
    const onGenerate = vi.fn()
    render(
      <BatchOperationsMenu
        selectedNodeIds={['a', 'b']}
        blockedReason={null}
        validateBlockedReason={null}
        onBatchDeleteClick={vi.fn()}
        onBatchTagApply={vi.fn()}
        onBatchValidateClick={vi.fn()}
        onBatchGenerateClick={onGenerate}
        isBatchGenerating={false}
      />
    )
    const btn = screen.getByTestId('batch-generate-from-selection')
    fireEvent.click(btn)
    expect(onGenerate).toHaveBeenCalled()
  })

  it('disables the button and skips the handler while a batch job is running (anti double-clic)', () => {
    const onGenerate = vi.fn()
    render(
      <BatchOperationsMenu
        selectedNodeIds={['a', 'b']}
        blockedReason={null}
        validateBlockedReason={null}
        onBatchDeleteClick={vi.fn()}
        onBatchTagApply={vi.fn()}
        onBatchValidateClick={vi.fn()}
        onBatchGenerateClick={onGenerate}
        isBatchGenerating
      />
    )
    const btn = screen.getByTestId('batch-generate-from-selection')
    expect(btn).toBeDisabled()
    fireEvent.click(btn)
    expect(onGenerate).not.toHaveBeenCalled()
  })
})

describe('BatchOperationsMenu : « Comparer » (story 12.2)', () => {
  const node = (id: string, type = 'dialogueNode') => ({ id, type, position: { x: 0, y: 0 }, data: {} })

  beforeEach(() => {
    useGraphStore.setState({ nodes: [node('a'), node('b'), node('c'), node('t', 'testNode')] })
    useReplyComparisonStore.getState().setAllowed(true)
  })
  afterEach(() => {
    useReplyComparisonStore.getState().setAllowed(false)
    useGraphStore.setState({ nodes: [] })
  })

  // Sans droit d'écriture : invité et lecteur comparent aussi.
  const menu = (selectedNodeIds: string[]) => (
    <BatchOperationsMenu
      selectedNodeIds={selectedNodeIds}
      blockedReason="La scène se charge."
      validateBlockedReason="La scène se charge."
      onBatchDeleteClick={vi.fn()}
      onBatchTagApply={vi.fn()}
      onBatchValidateClick={vi.fn()}
      onBatchGenerateClick={vi.fn()}
      isBatchGenerating={false}
    />
  )

  it('seulement avec deux répliques exactement', () => {
    const { rerender } = render(menu(['a']))
    for (const [ids, shown] of [
      [['a'], false],
      [['a', 'b'], true],
      [['a', 'b', 'c'], false],
      [['a', 't'], false],
    ] as Array<[string[], boolean]>) {
      rerender(menu(ids))
      expect(Boolean(screen.queryByRole('button', { name: 'Comparer' })), ids.join()).toBe(shown)
    }
  })

  it('ouvre la fenêtre sur les deux', () => {
    render(menu(['a', 'b']))
    fireEvent.click(screen.getByRole('button', { name: 'Comparer' }))
    expect(useReplyComparisonStore.getState()).toMatchObject({ firstId: 'a', secondId: 'b' })
  })

  it('hors scène ou au téléphone : absent', () => {
    useReplyComparisonStore.getState().setAllowed(false)
    render(menu(['a', 'b']))
    expect(screen.queryByRole('button', { name: 'Comparer' })).toBeNull()
  })
})
