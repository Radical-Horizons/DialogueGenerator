/**
 * Aide des raccourcis (ouverte par `Ctrl+/` de `Dashboard` seulement) et onglet « Raccourcis »
 * des options : même liste (`GENERAL_SHORTCUTS`). Ctrl+E y était annoncé sans écouteur monté ; le mode écriture
 * (`Ctrl+\`, écouteur posé à la main dans `Dashboard`) n'y figurait pas. Story 20.5, lot C :
 * CTRL+1–4 et CTRL+N (pris par le navigateur) retirés, ALT+N (nouvelle scène) ajouté.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { KeyboardShortcutsHelp } from './KeyboardShortcutsHelp'
import { GENERAL_SHORTCUTS, collectHelpShortcuts } from './generalShortcuts'
import { formatShortcut } from '../../hooks/useKeyboardShortcuts'

function shownKeyLabels(): string[] {
  const { container } = render(<KeyboardShortcutsHelp isOpen onClose={vi.fn()} />)
  return Array.from(container.querySelectorAll('kbd')).map((kbd) => kbd.textContent ?? '')
}

describe('KeyboardShortcutsHelp — raccourcis annoncés', () => {
  it("n'annonce plus Ctrl+E, qu'aucun composant monté n'enregistre", () => {
    expect(GENERAL_SHORTCUTS.map((s) => s.key)).not.toContain('ctrl+e')
    expect(shownKeyLabels()).not.toContain(formatShortcut('ctrl+e'))
  })

  it("annonce ALT+N (nouvelle scène) et Ctrl+\\ (mode focus de la scène, mode écriture de `/`)", () => {
    const labels = shownKeyLabels()

    expect(labels).toContain('Alt + N')
    expect(labels).toContain('Ctrl + \\')
    expect(screen.getByText('Nouvelle scène')).toBeInTheDocument()
    expect(
      screen.getByText('Scène : mode focus (classeur et fiche repliés) ; sections Éditer et Graphe : mode écriture'),
    ).toBeInTheDocument()
  })

  it("n'annonce plus les raccourcis que le navigateur prend : CTRL+1–4, CTRL+N", () => {
    const keys = GENERAL_SHORTCUTS.map((s) => s.key)
    for (const key of ['ctrl+1', 'ctrl+2', 'ctrl+3', 'ctrl+4', 'ctrl+n']) {
      expect(keys).not.toContain(key)
    }
    const labels = shownKeyLabels()
    for (const label of ['Ctrl + 1', 'Ctrl + 2', 'Ctrl + 3', 'Ctrl + 4', 'Ctrl + N']) {
      expect(labels).not.toContain(label)
    }
  })

  it("CTRL+/ n'est pas dans la liste globale : il ne vient que de `Dashboard` qui l'enregistre", () => {
    expect(GENERAL_SHORTCUTS.map((s) => s.key)).not.toContain('ctrl+/')
    const merged = collectHelpShortcuts([{ key: 'ctrl+/', description: "Afficher l'aide des raccourcis" }])
    expect(merged.filter((s) => s.key === 'ctrl+/')).toHaveLength(1)
  })

  it('story 18.9 : TAB, MAJ+TAB, ENTRÉE et ÉCHAP de la scène, une entrée par touche pour les deux vues', () => {
    const byKey = new Map(GENERAL_SHORTCUTS.map((s) => [s.key, s.description]))
    for (const key of ['tab', 'shift+tab', 'enter', 'escape']) {
      expect(GENERAL_SHORTCUTS.filter((s) => s.key === key), key).toHaveLength(1)
    }
    // Lot B : en Graphe, TAB et MAJ+TAB suivent l'ordre du flux.
    expect(byKey.get('tab')).toMatch(/Graphe : carte suivante dans l’ordre du flux/)
    expect(byKey.get('tab')).toMatch(/amenée en vue/)
    // Vrai pour les deux dispositions : à rang égal, de haut en bas ou de gauche à droite.
    expect(byKey.get('tab')).toMatch(/rang depuis l’ouverture, puis par position/)
    expect(byKey.get('tab')).not.toMatch(/de haut en bas/)
    expect(byKey.get('tab')).toMatch(/Script : suite vide suivante/)
    expect(byKey.get('shift+tab')).toMatch(/retour à la carte/)
    expect(byKey.get('shift+tab')).toMatch(/Graphe : carte précédente dans l’ordre du flux/)
    expect(byKey.get('enter')).toMatch(/écrire sa réplique/)
    // L'entrée globale masque « Continuer » de la vue Jouer : elle le redit.
    expect(byKey.get('enter')).toMatch(/vue Jouer : continuer/)
    expect(byKey.get('escape')).toMatch(/Fermer les modals\/panels/)
    expect(byKey.get('escape')).toMatch(/vers la carte/)
    const labels = shownKeyLabels()
    for (const label of ['Tab', 'Shift + Tab', 'Enter', 'Esc']) expect(labels).toContain(label)
  })

  it('la liste globale prime sur un raccourci dynamique de même touche', () => {
    const merged = collectHelpShortcuts([
      { key: 'alt+n', description: 'Créer une scène' },
      { key: 'ctrl+j', description: 'Aller à un nœud' },
    ])

    expect(merged.filter((s) => s.key === 'alt+n')).toEqual([{ key: 'alt+n', description: 'Nouvelle scène' }])
    expect(merged.map((s) => s.key)).toContain('ctrl+j')
  })
})
