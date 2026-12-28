/**
 * Réglages › Apparence (story 20.16) : chaque choix s'applique aussitôt sur `<html>` et
 * s'enregistre seul ; aucun bouton Enregistrer.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsAppearanceSection } from './SettingsAppearanceSection'
import { useAppearanceStore } from '../../store/appearanceStore'
import { useAuthStore } from '../../store/authStore'
import { useSampleSceneStore } from '../../store/sampleSceneStore'
import { APPEARANCE_STORAGE_KEY, DEFAULT_APPEARANCE } from '../../utils/appearance'
import { settingsSaveLabel, type SettingsSaveState } from '../../utils/settingsModel'

const putUserSettingsNamespace = vi.hoisted(() => vi.fn())
vi.mock('../../api/userSettings', () => ({
  putUserSettingsNamespace,
  getAllUserSettings: vi.fn().mockResolvedValue({}),
}))

const root = document.documentElement

beforeEach(() => {
  localStorage.clear()
  putUserSettingsNamespace.mockReset()
  putUserSettingsNamespace.mockResolvedValue({})
  useAuthStore.setState({ user: { id: 'w', username: 'marc', role: 'writer', is_active: true } as never, isAuthenticated: true })
  useAppearanceStore.setState({
    appearance: { ...DEFAULT_APPEARANCE },
    systemDark: true,
    systemHighContrast: false,
    systemReducedMotion: false,
    saveState: { status: 'idle' },
  })
})

afterEach(() => {
  for (const name of ['data-theme', 'data-contrast', 'data-motion', 'data-density', 'data-ambiance']) root.removeAttribute(name)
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

  it('« Scène d’exemple » masquée se remet ici, et s’enregistre dans le compte', async () => {
    const states: SettingsSaveState[] = []
    useSampleSceneStore.setState({ hidden: true, saveState: { status: 'idle' } })
    render(<SettingsAppearanceSection onSaveStateChange={(state) => states.push(state)} />)
    const row = within(screen.getByRole('radiogroup', { name: "Scène d'exemple" }))
    expect(row.getByRole('radio', { name: 'Masquée' })).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(row.getByRole('radio', { name: 'Affichée' }))
    expect(useSampleSceneStore.getState().hidden).toBe(false)
    await vi.waitFor(() => expect(states.at(-1)?.status).toBe('saved'))
    expect(putUserSettingsNamespace).toHaveBeenCalledWith('interface', { sample_scene: { hidden: false } })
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

  it('Contraste (story 14.3, board `Reglages`) : rangée entre Thème et Ambiance, appliquée aussitôt, mention du système', async () => {
    render(<SettingsAppearanceSection />)
    const groups = screen.getAllByRole('radiogroup').map((g) => document.getElementById(g.getAttribute('aria-labelledby') ?? '')?.textContent)
    expect(groups.slice(0, 3)).toEqual(['Thème', 'Contraste', 'Ambiance'])
    const group = within(screen.getByRole('radiogroup', { name: 'Contraste' }))
    expect(group.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Normal', 'Élevé', 'Suivre le système'])
    expect(screen.getByText('Élevé : textes et bords plus marqués.')).toBeInTheDocument()
    expect(group.getByRole('radio', { name: 'Suivre le système' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('appearance-contrast-hint')).toHaveTextContent('NORMAL EN CE MOMENT')
    act(() => useAppearanceStore.setState({ systemHighContrast: true }))
    expect(screen.getByTestId('appearance-contrast-hint')).toHaveTextContent('ÉLEVÉ EN CE MOMENT')

    fireEvent.click(group.getByRole('radio', { name: 'Élevé' }))

    expect(root.getAttribute('data-contrast')).toBe('eleve')
    expect(screen.queryByTestId('appearance-contrast-hint')).toBeNull()
    expect(JSON.parse(localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? '{}').contrast).toBe('eleve')
    await vi.waitFor(() =>
      expect(putUserSettingsNamespace).toHaveBeenCalledWith('interface', { appearance: { ...DEFAULT_APPEARANCE, contrast: 'eleve' } }),
    )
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
})
