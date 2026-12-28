/**
 * Aide des raccourcis (« ? » de la scène) et Réglages › Raccourcis : même table
 * (`GENERAL_SHORTCUTS`). Ctrl+E y était annoncé sans écouteur monté ; story 20.5 lot C :
 * CTRL+1–4 et CTRL+N (pris par le navigateur) retirés, ALT+N ajouté. Story 20.14 : table par
 * contexte, plusieurs touches par entrée, feuille cherchable (casse et accents ignorés).
 */
import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { useAuthStore } from '../../store/authStore'
import { useGraphStore } from '../../store/graphStore'
import { ShortcutsSheet } from './ShortcutsSheet'
import {
  GENERAL_SHORTCUTS,
  SHORTCUT_CONTEXTS,
  collectHelpShortcuts,
  formatShortcutLabel,
  groupHelpShortcuts,
} from '../../utils/generalShortcuts'

const allKeys = () => GENERAL_SHORTCUTS.flatMap((s) => s.keys)

function renderHelp() {
  render(<ShortcutsSheet />)
}
const shownKeyLabels = () => screen.getAllByTestId('shortcuts-key').map((dt) => dt.textContent ?? '')

describe('ShortcutsSheet — raccourcis annoncés', () => {
  it("n'annonce plus Ctrl+E, qu'aucun composant monté n'enregistre", () => {
    expect(allKeys()).not.toContain('ctrl+e')
    renderHelp()
    expect(shownKeyLabels()).not.toContain('CTRL+E')
  })

  it('annonce ALT+N (nouvelle scène) et CTRL+\\ (mode focus de la scène)', () => {
    renderHelp()
    const labels = shownKeyLabels()
    expect(labels).toContain('ALT+N')
    expect(labels).toContain('CTRL+\\')
    expect(screen.getByText('Nouvelle scène')).toBeInTheDocument()
    expect(screen.getByText('Mode focus (classeur, fiche et fil masqués, en-tête atténué)')).toBeInTheDocument()
  })

  it("n'annonce plus les raccourcis que le navigateur prend : CTRL+1–4, CTRL+N", () => {
    for (const key of ['ctrl+1', 'ctrl+2', 'ctrl+3', 'ctrl+4', 'ctrl+n']) expect(allKeys()).not.toContain(key)
  })

  it("n'annonce ni « / » ni CTRL+/, qu'aucun écran n'écoute", () => {
    for (const key of ['/', 'ctrl+/']) expect(allKeys()).not.toContain(key)
  })

  it('chaque entrée a un contexte connu ; une touche n’apparaît qu’une fois par contexte', () => {
    const seen = new Set<string>()
    for (const entry of GENERAL_SHORTCUTS) {
      expect(SHORTCUT_CONTEXTS).toContain(entry.context)
      expect(entry.keys.length).toBeGreaterThan(0)
      for (const key of entry.keys) {
        const id = `${entry.context}|${key}`
        expect(seen.has(id), id).toBe(false)
        seen.add(id)
      }
    }
  })

  it('story 18.9 et 20.14 : TAB, ENTRÉE, ÉCHAP disent leur sens dans chaque contexte', () => {
    const describe = (context: string, key: string) =>
      GENERAL_SHORTCUTS.find((s) => s.context === context && s.keys.includes(key))?.description
    expect(describe('Graphe', 'tab')).toMatch(/ordre du flux \(rang depuis l’ouverture, puis par position\), amenée en vue/)
    expect(describe('Script', 'tab')).toMatch(/Suite vide suivante/)
    expect(describe('Scène', 'shift+tab')).toMatch(/retour à la carte/)
    expect(describe('Graphe', 'enter')).toMatch(/écrire sa réplique/)
    expect(describe('Jouer', 'enter')).toBe('Continuer')
    expect(describe('Partout', 'escape')).toBe('Fermer la fenêtre, le panneau, le popover ou le menu ouvert')
    expect(describe('Scène', 'escape')).toMatch(/vers la carte/)
    expect(describe('Revue en série', 'escape')).toBe('Revenir au script')
  })

  it('la table l’emporte sur un raccourci dynamique de même touche ; un inconnu va dans « Cet écran »', () => {
    const merged = collectHelpShortcuts([
      { key: 'alt+n', description: 'Créer une scène' },
      { key: 'ctrl+0', description: 'Ajuster la vue' },
      { key: 'ctrl+0', description: 'Ajuster la vue (doublon)' },
    ])
    expect(merged.filter((s) => s.keys.includes('alt+n'))).toEqual([
      { context: 'Partout', keys: ['alt+n'], description: 'Nouvelle scène', account: true },
    ])
    expect(merged.filter((s) => s.keys.includes('ctrl+0'))).toHaveLength(1)
  })

  it('libellés en français, en CTRL', () => {
    expect(formatShortcutLabel('ctrl+shift+enter')).toBe('CTRL+MAJ+ENTRÉE')
    expect(formatShortcutLabel('escape')).toBe('ÉCHAP')
    expect(formatShortcutLabel('ctrl+arrowright')).toBe('CTRL+→')
    expect(formatShortcutLabel('1')).toBe('1–9')
    expect(formatShortcutLabel('?')).toBe('?')
  })
})

describe('Feuille des raccourcis — recherche et groupes', () => {
  it('invité : ni les gestes d’écriture, ni les écrans fermés', () => {
    const { user } = useAuthStore.getState()
    useAuthStore.setState({ user: { id: 'g', username: 'guest', role: 'guest', is_active: true } })
    try {
      renderHelp()
      const groups = screen.getAllByTestId('shortcuts-group').map((g) => g.getAttribute('aria-label'))
      expect(groups).toEqual(['Partout', 'Scène', 'Script', 'Graphe', 'Jouer'])
      const text = screen.getAllByTestId('shortcuts-group').map((g) => g.textContent).join('\n')
      expect(text).toContain('Ouvrir la palette de commandes')
      expect(text).not.toMatch(/Nouvelle scène|réglages|Générer|Supprimer|Annuler/)
    } finally {
      useAuthStore.setState({ user })
    }
  })

  it('scène en lecture seule : ni écriture ni génération ; ouvrir les réglages ou une scène neuve reste', () => {
    useGraphStore.setState({ canEditDocument: false })
    try {
      renderHelp()
      const text = screen.getAllByTestId('shortcuts-group').map((g) => g.textContent).join('\n')
      expect(text).toMatch(/Nouvelle scène/)
      expect(text).toMatch(/Ouvrir les réglages/)
      expect(text).not.toMatch(/Générer|générer|Supprimer|Annuler|Rétablir|déplacer la carte|Garder la réplique/)
    } finally {
      useGraphStore.setState({ canEditDocument: true })
    }
  })

  it('groupée par contexte, dans l’ordre de la table', () => {
    renderHelp()
    const groups = screen.getAllByTestId('shortcuts-group').map((g) => g.getAttribute('aria-label'))
    expect(groups.slice(0, SHORTCUT_CONTEXTS.length)).toEqual([...SHORTCUT_CONTEXTS])
  })

  it('« Chercher un raccourci » ignore casse et accents, cherche dans la touche, l’action et le contexte', () => {
    renderHelp()
    const search = screen.getByRole('searchbox', { name: 'Chercher un raccourci' })
    fireEvent.change(search, { target: { value: 'ECHAP' } })
    const groups = screen.getAllByTestId('shortcuts-group')
    for (const group of groups) {
      for (const dt of within(group).getAllByTestId('shortcuts-key')) expect(dt.textContent).toMatch(/ÉCHAP/)
    }
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(
      expect.arrayContaining(['Partout', 'Scène', 'Revue en série', 'Réécriture']),
    )

    fireEvent.change(search, { target: { value: 'lentille technique' } })
    expect(shownKeyLabels()).toEqual(['L'])

    fireEvent.change(search, { target: { value: 'revue en serie' } })
    expect(screen.getAllByTestId('shortcuts-group').map((g) => g.getAttribute('aria-label'))).toEqual(['Revue en série'])

    fireEvent.change(search, { target: { value: 'zzz introuvable' } })
    expect(screen.getByTestId('shortcuts-empty')).toHaveTextContent('Aucun raccourci ne correspond à « zzz introuvable ».')
  })

  it('groupHelpShortcuts est pur : requête vide = toute la table', () => {
    const groups = groupHelpShortcuts(GENERAL_SHORTCUTS, '', formatShortcutLabel)
    expect(groups.reduce((n, g) => n + g.entries.length, 0)).toBe(GENERAL_SHORTCUTS.length)
  })
})
