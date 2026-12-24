import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reloadAfterSave, watchForNewVersion } from '../../utils/newVersionNotice'
import { NewVersionBanner } from './NewVersionBanner'

vi.mock('../../utils/newVersionNotice', () => ({
  watchForNewVersion: vi.fn(() => () => undefined),
  reloadAfterSave: vi.fn(() => new Promise(() => {})),
}))

const announce = () => act(() => vi.mocked(watchForNewVersion).mock.calls[0][0]())

describe('NewVersionBanner', () => {
  beforeEach(() => vi.clearAllMocks())

  it('n’apparaît qu’à une nouvelle version, et recharge seulement au clic', () => {
    render(<NewVersionBanner />)
    expect(screen.queryByRole('status')).toBeNull()
    announce()
    expect(screen.getByRole('status')).toHaveTextContent('Nouvelle version disponible')
    expect(reloadAfterSave).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Recharger' }))
    expect(reloadAfterSave).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toBeDisabled()
  })

  it('se ferme sans recharger', () => {
    render(<NewVersionBanner />)
    announce()
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }))
    expect(screen.queryByRole('status')).toBeNull()
    expect(reloadAfterSave).not.toHaveBeenCalled()
  })
})
