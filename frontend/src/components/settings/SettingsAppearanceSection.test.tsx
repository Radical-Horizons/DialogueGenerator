/**
 * Réglages › Apparence (story 20.16) : chaque choix s'applique aussitôt sur `<html>` et
 * s'enregistre seul ; aucun bouton Enregistrer.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsAppearanceSection } from './SettingsAppearanceSection'
import { useAppearanceStore } from '../../store/appearanceStore'
import { useAuthStore } from '../../store/authStore'
import { LEGACY_INSPECTOR_STORAGE_KEY, useUiLayoutStore } from '../../store/uiLayoutStore'
import { APPEARANCE_STORAGE_KEY, DEFAULT_APPEARANCE } from '../../utils/appearance'
import { settingsSaveLabel, type SettingsSaveState } from './settingsModel'

const putUserSettingsNamespace = vi.hoisted(() => vi.fn())
vi.mock('../../api/userSettings', () => ({
  putUserSettingsNamespace,
  getAllUserSettings: vi.fn().mockResolvedValue({}),
  getUserSettingsNamespace: vi.fn().mockResolvedValue({}),
}))

const root = document.documentElement

beforeEach(() => {
  localStorage.clear()
  useUiLayoutStore.setState({ legacyInspector: false })
  putUserSettingsNamespace.mockReset()
  putUserSettingsNamespace.mockResolvedValue({})
  useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true } as never, isAuthenticated: true })
  useAppearanceStore.setState({
    appearance: { ...DEFAULT_APPEARANCE },
    systemDark: true,
    systemReducedMotion: false,
    saveState: { status: 'idle' },
  })
})

afterEach(() => {
  for (const name of ['data-theme', 'data-motion', 'data-density', 'data-ambiance']) root.removeAttribute(name)
  root.removeAttribute('style')
})

describe('SettingsAppearanceSection', () => {
  it('board `Reglages` : thème, ambiance, taille, mesure, densité, mouvement, aperçu ; pas de bouton Enregistrer', () => {
    render(<SettingsAppearanceSection />)
    const themes = within(screen.getByRole('radiogroup', { name: 'Thème' })).getAllByRole('radio')
    expect(themes.map((t) => t.getAttribute('aria-label') ?? t.textContent)).toEqual(['Nuit', 'Papier', 'Suivre le système'])
    expect(themes[0]).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('slider', { name: 'Taille des répliques' })).toHaveValue('19')
    expect(screen.getByTestId('appearance-size-value')).toHaveTextContent('19 PX')
    expect(within(screen.getByRole('radiogroup', { name: 'Mesure de lecture' })).getAllByRole('radio').map((r) => r.textContent)).toEqual([
      '64 CAR.',
      '72 CAR.',
      '80 CAR.',
    ])
    expect(screen.getByRole('radiogroup', { name: 'Densité' })).toBeInTheDocument()
    expect(screen.getByTestId('appearance-motion-state')).toHaveTextContent('SYSTÈME : AUCUNE DEMANDE')
    expect(screen.getByTestId('appearance-preview-summary')).toHaveTextContent('19 PX · 72 CAR. · CONFORTABLE')
    const levels = within(screen.getByRole('radiogroup', { name: 'Ambiance' })).getAllByRole('radio')
    expect(levels.map((r) => r.getAttribute('aria-label'))).toEqual(['Pleine', 'Réduite', 'Aucune'])
    expect(levels[0]).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('button', { name: /Enregistrer|Appliquer|Sauvegarder/ })).toBeNull()
  })

  it('choisir Papier : `data-theme="papier"` aussitôt, copie locale, puis compte ; « ENREGISTRÉ · hh:mm »', async () => {
    const states: SettingsSaveState[] = []
    render(<SettingsAppearanceSection onSaveStateChange={(state) => states.push(state)} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Papier' }))
    expect(root.getAttribute('data-theme')).toBe('papier')
    expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}').theme).toBe('papier')
    await vi.waitFor(() => expect(states.at(-1)?.status).toBe('saved'))
    expect(settingsSaveLabel(states.at(-1)!)).toMatch(/^ENREGISTRÉ · \d\d:\d\d$/)
    expect(putUserSettingsNamespace).toHaveBeenCalledWith('interface', { appearance: { ...DEFAULT_APPEARANCE, theme: 'papier' } })
  })

  it('Ambiance (story 20.20) : textes du board, Aucune posée aussitôt, gardée en local et envoyée au compte', async () => {
    const states: SettingsSaveState[] = []
    render(<SettingsAppearanceSection onSaveStateChange={(state) => states.push(state)} />)
    const group = screen.getByRole('radiogroup', { name: 'Ambiance' })
    expect(within(group).getByRole('radio', { name: 'Réduite' })).toHaveAccessibleDescription(
      'Teinte du lieu et pastilles d’initiales : aucune image chargée.',
    )
    expect(group).toHaveTextContent('AUCUNE TEINTE · AUCUNE IMAGE')
    expect(screen.getByText("La couleur du lieu et les visages des personnages. Le texte n'est jamais teinté.")).toBeInTheDocument()

    fireEvent.click(within(group).getByRole('radio', { name: 'Aucune' }))

    expect(within(group).getByRole('radio', { name: 'Aucune' })).toHaveAttribute('aria-checked', 'true')
    expect(root.getAttribute('data-ambiance')).toBe('aucune')
    expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}').ambiance).toBe('aucune')
    await vi.waitFor(() => expect(states.at(-1)?.status).toBe('saved'))
    expect(putUserSettingsNamespace).toHaveBeenCalledWith('interface', { appearance: { ...DEFAULT_APPEARANCE, ambiance: 'aucune' } })
  })

  it('PUT en échec : le réglage reste, « NON ENREGISTRÉ »', async () => {
    putUserSettingsNamespace.mockRejectedValue(new Error('500'))
    const states: SettingsSaveState[] = []
    render(<SettingsAppearanceSection onSaveStateChange={(state) => states.push(state)} />)
    fireEvent.click(screen.getByRole('radio', { name: '80 CAR.' }))
    await vi.waitFor(() => expect(states.at(-1)?.status).toBe('error'))
    expect(settingsSaveLabel(states.at(-1)!)).toMatch(/^NON ENREGISTRÉ/)
    expect(screen.getByRole('radio', { name: '80 CAR.' })).toHaveAttribute('aria-checked', 'true')
    expect(useAppearanceStore.getState().appearance.measure).toBe(80)
  })

  it('taille, densité, mouvement : variables et attributs posés sur <html>', () => {
    render(<SettingsAppearanceSection />)
    fireEvent.change(screen.getByRole('slider', { name: 'Taille des répliques' }), { target: { value: '22' } })
    expect(root.style.getPropertyValue('--dg-reading-size')).toBe('22px')
    expect(screen.getByTestId('appearance-preview-summary')).toHaveTextContent('22 PX · 72 CAR. · CONFORTABLE')
    fireEvent.click(screen.getByRole('radio', { name: 'Compacte' }))
    expect(root.getAttribute('data-density')).toBe('compact')
    fireEvent.click(screen.getByRole('radio', { name: 'Toujours réduire' }))
    expect(root.getAttribute('data-motion')).toBe('reduce')
    expect(screen.getByTestId('appearance-motion-state')).toHaveTextContent('AUCUNE ANIMATION')
  })

  it('« Suivre le système » : la mention suit le système en direct', () => {
    render(<SettingsAppearanceSection />)
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Thème' })).getByRole('radio', { name: /Suivre le système/ }))
    act(() => useAppearanceStore.setState({ systemDark: false }))
    expect(screen.getByTestId('appearance-system-hint')).toHaveTextContent('PAPIER EN CE MOMENT')
    expect(screen.getByTestId('settings-appearance')).toHaveAttribute('data-effective-theme', 'papier')
  })

  it('invité : réglage appliqué et gardé en local, rien envoyé au compte', () => {
    useAuthStore.setState({ user: { id: 'g', username: 'invité', role: 'guest', is_active: true } as never, isAuthenticated: true })
    render(<SettingsAppearanceSection />)
    fireEvent.click(screen.getByRole('radio', { name: 'Papier' }))
    expect(root.getAttribute('data-theme')).toBe('papier')
    expect(putUserSettingsNamespace).not.toHaveBeenCalled()
  })

  describe('« Ancien éditeur » (story 20.15)', () => {
    it('R9-1 : masqué par défaut, après la grille et avant l’aperçu', () => {
      render(<SettingsAppearanceSection />)
      const group = screen.getByRole('radiogroup', { name: 'Ancien éditeur' })
      expect(group).toHaveAttribute('data-testid', 'appearance-legacy-editor')
      const options = within(group).getAllByRole('radio')
      expect(options.map((o) => o.textContent)).toEqual(['Masqué', 'Affiché'])
      expect(options[0]).toHaveAttribute('aria-checked', 'true')
      const motion = screen.getByRole('radiogroup', { name: 'Mouvement réduit' })
      const preview = screen.getByRole('region', { name: 'Aperçu' })
      expect(motion.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(group.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    })

    it('R9-3 / R9-4 : « Affiché » pose `ui.legacyInspector = 1`, « Masqué » la retire ; rien au compte', () => {
      render(<SettingsAppearanceSection />)
      const group = screen.getByRole('radiogroup', { name: 'Ancien éditeur' })
      fireEvent.click(within(group).getByRole('radio', { name: 'Affiché' }))
      expect(localStorage.getItem(LEGACY_INSPECTOR_STORAGE_KEY)).toBe('1')
      expect(useUiLayoutStore.getState().legacyInspector).toBe(true)
      expect(within(group).getByRole('radio', { name: 'Affiché' })).toHaveAttribute('aria-checked', 'true')

      fireEvent.click(within(group).getByRole('radio', { name: 'Masqué' }))
      expect(localStorage.getItem(LEGACY_INSPECTOR_STORAGE_KEY)).toBeNull()
      expect(useUiLayoutStore.getState().legacyInspector).toBe(false)
      expect(putUserSettingsNamespace).not.toHaveBeenCalled()
    })

    it('R6-1 : réglage déjà affiché sur ce poste, la case « Affiché » est cochée', () => {
      useUiLayoutStore.setState({ legacyInspector: true })
      render(<SettingsAppearanceSection />)
      expect(
        within(screen.getByRole('radiogroup', { name: 'Ancien éditeur' })).getByRole('radio', { name: 'Affiché' }),
      ).toHaveAttribute('aria-checked', 'true')
    })
  })
})
