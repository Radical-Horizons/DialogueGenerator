/**
 * Tests menu batch — CTA génération FR88.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BatchOperationsMenu } from './BatchOperationsMenu'

describe('BatchOperationsMenu generate CTA', () => {
  it('shows generate button and calls handler when ≥2 selected', () => {
    const onGenerate = vi.fn()
    render(
      <BatchOperationsMenu
        selectedNodeIds={['a', 'b']}
        canEditGraph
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
        canEditGraph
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
