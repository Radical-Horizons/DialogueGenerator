import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { JournalRecoveryBanner } from './JournalRecoveryBanner'
import { useGraphStore } from '../../store/graphStore'
import type { JournalEntry } from '../../utils/graphJournal'

const { resumeJournal: realResume, discardJournalRecovery: realDiscard } = useGraphStore.getState()

const savedAt = new Date(2026, 11, 3, 11, 24).getTime()

const entry: JournalEntry = {
  documentId: 'scene-a',
  seq: 4,
  baseRevision: 3,
  savedAt,
  document: { schemaVersion: '1.2.0', nodes: [] },
  scene: null,
  layout: {},
  flagBindings: [],
  dirty: { scene: false, title: false, flags: false },
}

function propose(conflict: boolean, documentId = 'scene-a') {
  const resumeJournal = vi.fn()
  const discardJournalRecovery = vi.fn()
  useGraphStore.setState({
    documentId: 'scene-a',
    journalRecovery: { documentId, entry, conflict, serverRevision: conflict ? 5 : 3 },
    resumeJournal,
    discardJournalRecovery,
  })
  return { resumeJournal, discardJournalRecovery }
}

afterEach(() => {
  cleanup()
  useGraphStore.setState({ resumeJournal: realResume, discardJournalRecovery: realDiscard })
  useGraphStore.getState().resetGraph()
})

describe('JournalRecoveryBanner', () => {
  it('rien à reprendre : rien affiché', () => {
    useGraphStore.setState({ documentId: 'scene-a', journalRecovery: null })
    render(<JournalRecoveryBanner />)
    expect(screen.queryByTestId('journal-recovery-banner')).toBeNull()
  })

  it('annonce la saisie retrouvée avec son heure, Reprendre seul bouton plein', async () => {
    const { resumeJournal } = propose(false)
    render(<JournalRecoveryBanner />)

    const region = screen.getByRole('region', { name: 'Modifications retrouvées' })
    expect(region).toBe(screen.getByTestId('journal-recovery-banner'))
    const status = screen.getByRole('status')
    expect(region).toContainElement(status)
    expect(status).toHaveTextContent('MODIFICATIONS NON ENREGISTRÉES RETROUVÉES · 11:24')
    expect(status.querySelector('button')).toBeNull()
    expect(screen.queryByTestId('journal-recovery-conflict')).toBeNull()
    const resume = screen.getByRole('button', { name: 'Reprendre' })
    expect(resume.style.background).not.toBe('transparent')
    expect(screen.getByRole('button', { name: 'Écarter' }).style.background).toBe('transparent')

    await userEvent.click(resume)
    expect(resumeJournal).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['sous 1024 px : cible tactile de 44 px', 800, '44px'],
    ['bureau : 28 px, au-dessus du minimum de 24 px', 1280, '28px'],
  ])('boutons %s', (_name, width, height) => {
    const before = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
    try {
      propose(false)
      render(<JournalRecoveryBanner />)
      expect(screen.getByRole('button', { name: 'Reprendre' }).style.height).toBe(height)
      expect(screen.getByRole('button', { name: 'Écarter' }).style.height).toBe(height)
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: before })
    }
  })

  it('conflit : dit que Reprendre remplace la version plus récente', () => {
    propose(true)
    render(<JournalRecoveryBanner />)
    expect(screen.getByTestId('journal-recovery-conflict')).toHaveTextContent(
      'MODIFIÉ AILLEURS DEPUIS · REPRENDRE REMPLACE CETTE VERSION',
    )
  })

  it('Écarter délègue au store', async () => {
    const { discardJournalRecovery } = propose(false)
    render(<JournalRecoveryBanner />)
    await userEvent.click(screen.getByRole('button', { name: 'Écarter' }))
    expect(discardJournalRecovery).toHaveBeenCalledTimes(1)
  })

  it('journal d’un autre dialogue que celui ouvert : rien affiché', () => {
    propose(false, 'scene-b')
    render(<JournalRecoveryBanner />)
    expect(screen.queryByTestId('journal-recovery-banner')).toBeNull()
  })
})
