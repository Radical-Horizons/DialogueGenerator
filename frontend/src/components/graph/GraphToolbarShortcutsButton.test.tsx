/**
 * « ? » de la barre du graphe : il ouvre la feuille commune, et la table n'annonce que des touches que
 * `useGraphToolbar` enregistre. La liste à part annonçait Ctrl+F (laissé au navigateur) pour la
 * recherche, enregistrée sur Ctrl+Shift+F, et Ctrl+Shift+F pour les filtres, sur Ctrl+Alt+F.
 */
import { useState } from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GraphToolbarShortcutsButton } from './GraphToolbarShortcutsButton'
import { GRAPH_SHORTCUT_KEYS } from '../../utils/graphShortcutKeys'
import { GENERAL_SHORTCUTS, formatShortcutLabel } from '../../utils/generalShortcuts'
import { useGraphToolbar } from '../../hooks/useGraphToolbar'
import { getAllShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useGraphStore } from '../../store/graphStore'

vi.mock('../../api/graph', () => ({
  generateNode: vi.fn(),
  validateGraph: vi.fn(),
}))

function Toolbar() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <GraphToolbarShortcutsButton showShortcutsTooltip={open} setShowShortcutsTooltip={setOpen} />
      <button type="button">Ailleurs</button>
    </>
  )
}

const button = () => screen.getByRole('button', { name: 'Raccourcis du graphe' })
const sheet = () => screen.queryByRole('dialog', { name: 'Raccourcis' })

async function openSheet() {
  render(<Toolbar />)
  await userEvent.click(button())
  return screen.getByRole('dialog', { name: 'Raccourcis' })
}

const graphKeys = (dialog: HTMLElement) =>
  within(within(dialog).getByRole('region', { name: 'Graphe' }))
    .getAllByTestId('shortcuts-key')
    .flatMap((dt) => (dt.textContent ?? '').split(' / '))

describe('GraphToolbarShortcutsButton', () => {
  beforeEach(() => {
    useGraphStore.getState().resetGraph()
  })

  it('ouvre la feuille commune, cherchable, au clic seulement', async () => {
    render(<Toolbar />)
    await userEvent.hover(button())
    expect(sheet()).toBeNull()
    expect(button()).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(button())
    expect(button()).toHaveAttribute('aria-expanded', 'true')
    expect(within(sheet()!).getByRole('searchbox', { name: 'Chercher un raccourci' })).toHaveFocus()

    await userEvent.click(button())
    expect(sheet()).toBeNull()
  })

  it('ÉCHAP ferme et rend le focus au bouton ; un clic ailleurs ferme', async () => {
    await openSheet()
    await userEvent.keyboard('{Escape}')
    expect(sheet()).toBeNull()
    expect(button()).toHaveFocus()

    await userEvent.click(button())
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Ailleurs' }))
    expect(sheet()).toBeNull()
  })

  it('clavier du téléphone ouvert par le champ (fenêtre redimensionnée) : la feuille reste, le focus aussi', async () => {
    const dialog = await openSheet()
    fireEvent(window, new Event('resize'))
    expect(sheet()).toBe(dialog)
    expect(within(dialog).getByRole('searchbox')).toHaveFocus()
  })

  it('chaque touche du graphe est dans la table et enregistrée par useGraphToolbar', () => {
    const { unmount } = renderHook(() => useGraphToolbar(vi.fn(), 'dialogue.json', false, false, 'LR'))
    const registered = getAllShortcuts().map((s) => s.key)
    const tableKeys = GENERAL_SHORTCUTS.flatMap((entry) => entry.keys)
    for (const key of Object.values(GRAPH_SHORTCUT_KEYS)) {
      expect(registered).toContain(key)
      expect(tableKeys).toContain(key)
    }
    // Aucune combinaison du graphe annoncée sans écouteur (les gestes de souris n'en ont pas ici).
    const combos = GENERAL_SHORTCUTS.filter((entry) => entry.context === 'Graphe')
      .flatMap((entry) => entry.keys)
      .filter((key) => /^(ctrl|alt)\+/.test(key) && !key.endsWith('glisser'))
    expect(combos.length).toBeGreaterThan(0)
    for (const key of combos) expect(registered, `« ${key} » annoncé sans être enregistré`).toContain(key)
    unmount()
  })

  it('recherche sur CTRL+MAJ+F et filtres sur CTRL+ALT+F, CTRL+F seul laissé au navigateur', async () => {
    const shown = graphKeys(await openSheet())
    expect(shown).toContain('CTRL+MAJ+F')
    expect(shown).toContain('CTRL+ALT+F')
    expect(shown).toContain(formatShortcutLabel(GRAPH_SHORTCUT_KEYS.fitView))
    expect(shown).not.toContain('CTRL+F')
  })

  it('dit les gestes de souris du graphe', async () => {
    const shown = graphKeys(await openSheet())
    for (const gesture of ['CLIC DROIT', 'DOUBLE-CLIC', 'MOLETTE', 'ESPACE+GLISSER', 'MAJ+CLIC', 'MAJ+GLISSER', 'CTRL+GLISSER'])
      expect(shown).toContain(gesture)
  })

  it('compte en lecture seule : le menu et la sélection multiple restent, pas les gestes d’écriture', async () => {
    useGraphStore.setState({ canEditDocument: false })
    try {
      const shown = graphKeys(await openSheet())
      expect(shown).toContain('CLIC DROIT')
      expect(shown).toContain('MAJ+CLIC')
      expect(shown).not.toContain('CTRL+GLISSER')
      expect(shown).not.toContain('CTRL+G')
    } finally {
      useGraphStore.setState({ canEditDocument: true })
    }
  })
})
