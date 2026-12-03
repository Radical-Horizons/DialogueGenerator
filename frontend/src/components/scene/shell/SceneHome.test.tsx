/**
 * Accueil provisoire de `/scene` (story 20.5, lot C) : liste, vide, invité, erreur.
 */
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { UnityDialogueMetadata } from '../../../types/api'
import { SCENE_HOME_EMPTY_TEXT, SCENE_HOME_READ_ONLY, SceneHome, type SceneHomeProps } from './SceneHome'
import { formatSceneModified } from './sceneRoute'

const scene = (filename: string, modified_time: string, title: string, reply_count: number): UnityDialogueMetadata => ({
  filename,
  file_path: '',
  size_bytes: 0,
  modified_time,
  title,
  reply_count,
})

const SCENES = [
  scene('plis.json', '2026-11-01T09:00:00', "Rencontre dans les plis d'ossements", 11),
  scene('forgeron.json', '2026-12-02T09:00:00', 'Rencontre avec le forgeron itinérant', 19),
  scene('korga.json', '2026-10-01T09:00:00', "Rencontre initiale avec Korga l'Effritée", 6),
  scene('voknir.json', '2026-09-01T09:00:00', "Voknir, l'atelier du cartographe", 48),
]

function renderHome(props: Partial<SceneHomeProps> = {}) {
  const onCreateScene = vi.fn()
  const onOpenScene = vi.fn()
  render(
    <SceneHome
      scenes={SCENES}
      isLoading={false}
      loadError={false}
      onCreateScene={onCreateScene}
      creating={false}
      createError={null}
      onOpenScene={onOpenScene}
      {...props}
    />,
  )
  return { onCreateScene, onOpenScene }
}

describe('SceneHome', () => {
  it('titre « Scènes », compteur mono, une ligne par scène, la plus récente en haut', () => {
    const { onOpenScene } = renderHome()

    expect(screen.getByRole('heading', { name: 'Scènes' })).toBeInTheDocument()
    expect(screen.getByTestId('scene-home-summary')).toHaveTextContent('4 SCÈNES · 84 RÉPLIQUES')
    const rows = screen.getAllByTestId('scene-home-item')
    expect(rows).toHaveLength(4)
    expect(within(rows[0]).getByText('Rencontre avec le forgeron itinérant')).toBeInTheDocument()
    expect(rows[0]).toHaveTextContent(/19 RÉPLIQUES · MODIFIÉE /)

    fireEvent.click(rows[1])
    expect(onOpenScene).toHaveBeenCalledWith(SCENES[0])
  })

  it('un seul bouton plein « Nouvelle scène ALT+N », qui crée', () => {
    const { onCreateScene } = renderHome()
    const button = screen.getByRole('button', { name: /Nouvelle scène/ })
    expect(button).toHaveTextContent('Nouvelle scèneALT+N')
    fireEvent.click(button)
    expect(onCreateScene).toHaveBeenCalledTimes(1)
  })

  it('pendant la création, le bouton ne relance rien', () => {
    renderHome({ creating: true })
    expect(screen.getByRole('button', { name: /Nouvelle scène/ })).toBeDisabled()
  })

  it('vide : phrase du board 06 et bouton', () => {
    renderHome({ scenes: [] })
    expect(screen.getByRole('heading', { name: "Aucune scène pour l'instant." })).toBeInTheDocument()
    expect(screen.getByText(SCENE_HOME_EMPTY_TEXT)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Nouvelle scène/ })).toBeInTheDocument()
  })

  it('invité : aucun bouton, la lecture seule est dite', () => {
    renderHome({ onCreateScene: undefined })
    expect(screen.queryByRole('button', { name: /Nouvelle scène/ })).toBeNull()
    expect(screen.getByText(SCENE_HOME_READ_ONLY)).toBeInTheDocument()
  })

  it('échec de création : message dans l’Accueil', () => {
    renderHome({ createError: 'Création impossible : réseau' })
    expect(screen.getByRole('alert')).toHaveTextContent('Création impossible : réseau')
  })
})

describe('formatSceneModified', () => {
  const now = new Date(2026, 11, 3, 15, 0)
  it.each([
    [new Date(2026, 11, 3, 11, 24), "MODIFIÉE AUJOURD'HUI · 11:24"],
    [new Date(2026, 11, 2, 23, 0), 'MODIFIÉE HIER'],
    [new Date(2026, 11, 1, 9, 0), 'MODIFIÉE IL Y A 2 JOURS'],
    [new Date(2026, 3, 1, 9, 0), 'MODIFIÉE IL Y A 8 MOIS'],
    [new Date(2024, 0, 1, 9, 0), 'MODIFIÉE IL Y A 2 ANS'],
  ])('%s → %s', (date, expected) => {
    expect(formatSceneModified(date.toISOString(), now)).toBe(expected)
  })

  it('date illisible : rien', () => {
    expect(formatSceneModified('pas une date', now)).toBeNull()
  })
})
