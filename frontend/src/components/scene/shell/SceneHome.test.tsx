/**
 * Accueil de `/scene` : liste, vide, invité, erreur (story 20.5, lot C) ; totaux, lignes
 * complètes, distribution et « REPRENDRE » (story 20.26, lot A).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { UnityDialogueMetadata } from '../../../types/api'
import { SCENE_RESUME_STORAGE_KEY, type SceneResume } from '../../../utils/sceneResume'
import { SCENE_HOME_EMPTY_TEXT, SCENE_HOME_READ_ONLY, SceneHome, type SceneHomeProps } from './SceneHome'
import { castInitials, sceneCast, sceneExcerptView } from './sceneHomeModel'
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

afterEach(() => {
  window.localStorage.clear()
})

function renderHome(props: Partial<SceneHomeProps> = {}) {
  const onCreateScene = vi.fn()
  const onOpenScene = vi.fn()
  const onResumeScene = vi.fn()
  render(
    <SceneHome
      scenes={SCENES}
      isLoading={false}
      loadError={false}
      onCreateScene={onCreateScene}
      creating={false}
      createError={null}
      onOpenScene={onOpenScene}
      onResumeScene={onResumeScene}
      {...props}
    />,
  )
  return { onCreateScene, onOpenScene, onResumeScene }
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

const FORGERON: UnityDialogueMetadata = {
  ...scene('forgeron.json', '2026-12-02T09:00:00', 'Rencontre avec le forgeron itinérant', 19),
  excerpt: "Ah. Une présence qui marche sur le monde sans y laisser d'empreinte.",
  pending_count: 2,
  open_slot_count: 1209,
  empty_choice_count: 12,
  cast: [
    { name: "Grish T'vok", role: 'npc' },
    { name: 'Uresaïr', role: 'pc' },
  ],
}

function storeResume(resume: Partial<SceneResume> = {}) {
  window.localStorage.setItem(
    SCENE_RESUME_STORAGE_KEY,
    JSON.stringify({
      sceneId: 'forgeron',
      view: 'jouer',
      at: new Date().toISOString(),
      position: 'réponse 01 · Réussite, suite à écrire',
      ...resume,
    }),
  )
}

describe('SceneHome — lignes complètes (20.26)', () => {
  it('totaux : scènes, répliques, suites à écrire (milliers groupés)', () => {
    renderHome({ scenes: [FORGERON, SCENES[0]] })
    expect(screen.getByTestId('scene-home-summary')).toHaveTextContent('2 SCÈNES · 30 RÉPLIQUES · 1 209 SUITES À ÉCRIRE')
  })

  it('ligne : extrait entre « », comptes dans l’ordre, compte nul omis, distribution PNJ puis PJ', () => {
    renderHome({ scenes: [FORGERON, { ...SCENES[0], pending_count: 0, empty_choice_count: 0, open_slot_count: 3 }] })
    const [first, second] = screen.getAllByTestId('scene-home-item')

    const excerpt = within(first).getByTestId('scene-home-excerpt')
    expect(excerpt).toHaveAttribute('data-kind', 'speech')
    expect(excerpt).toHaveTextContent("« Ah. Une présence qui marche sur le monde sans y laisser d'empreinte. »")
    expect(within(first).getByTestId('scene-home-meta')).toHaveTextContent(
      /^19 RÉPLIQUES · 2 À VALIDER · 1 209 SUITES À ÉCRIRE · 12 RÉPONSES VIDES · MODIFIÉE /,
    )
    const cast = within(first).getByRole('group', { name: 'Distribution' })
    expect(cast).toHaveTextContent("GTGrish T'vok PNJ")
    expect(cast).toHaveTextContent('UUresaïr PJ')

    expect(within(second).getByTestId('scene-home-meta')).toHaveTextContent(/^11 RÉPLIQUES · 3 SUITES À ÉCRIRE · MODIFIÉE /)
    expect(within(second).queryByTestId('scene-home-excerpt')).toBeNull()
  })

  it('didascalie d’ouverture : sans guillemets ; distribution sans fiche depuis les locuteurs', () => {
    renderHome({
      scenes: [
        {
          ...SCENES[3],
          excerpt: '*Voknir est agenouillé, presque immobile.* Entrez.',
          speakers: ['Uresaïr', "Voknir Esh'Maradel"],
        },
      ],
    })
    const excerpt = screen.getByTestId('scene-home-excerpt')
    expect(excerpt).toHaveAttribute('data-kind', 'narration')
    expect(excerpt).toHaveTextContent(/^Voknir est agenouillé, presque immobile\.$/)
    expect(screen.getByTestId('scene-home-cast')).toHaveTextContent("VEVoknir Esh'Maradel PNJUUresaïr PJ")
  })

  it('JSON illisible : ni extrait ni comptes, la ligne reste', () => {
    renderHome({ scenes: [{ ...scene('casse.json', '2026-12-01T09:00:00', 'Cassée', 0), reply_count: null }] })
    const row = screen.getByTestId('scene-home-item')
    expect(within(row).queryByTestId('scene-home-excerpt')).toBeNull()
    expect(within(row).getByTestId('scene-home-meta')).toHaveTextContent(/^MODIFIÉE /)
  })

  it('téléphone : distribution sous le texte, position de reprise sous « REPRENDRE »', () => {
    storeResume()
    renderHome({ scenes: [FORGERON], compact: true })
    expect(screen.getByTestId('scene-home-item')).toHaveStyle({ display: 'flex', flexDirection: 'column' })
    expect(screen.getByTestId('scene-home-resume')).toHaveStyle({ flexWrap: 'wrap' })
  })
})

describe('SceneHome — REPRENDRE (20.26)', () => {
  it('nomme la scène, sa position et l’heure ; le clic la reprend', () => {
    storeResume({ at: new Date(2026, 11, 11, 11, 24).toISOString() })
    const { onResumeScene } = renderHome({ scenes: [FORGERON] })
    const line = screen.getByTestId('scene-home-resume')
    expect(line).toHaveTextContent('REPRENDRE')
    expect(line).toHaveTextContent('Rencontre avec le forgeron itinérant — réponse 01 · Réussite, suite à écrire')
    expect(line).toHaveTextContent(/LAISSÉE (À|LE \d\d\/\d\d(\/\d{4})? À) 11:24/)
    fireEvent.click(line)
    expect(onResumeScene).toHaveBeenCalledWith(expect.objectContaining({ sceneId: 'forgeron', view: 'jouer' }))
  })

  it('↵ hors champ et hors bouton reprend ; ↵ sur une ligne de scène ne reprend pas', () => {
    storeResume()
    const { onResumeScene } = renderHome({ scenes: [FORGERON] })
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onResumeScene).toHaveBeenCalledTimes(1)

    const row = screen.getByTestId('scene-home-item')
    row.focus()
    fireEvent.keyDown(row, { key: 'Enter' })
    expect(onResumeScene).toHaveBeenCalledTimes(1)
  })

  it('scène absente de la liste : pas de « REPRENDRE », ↵ ne fait rien', () => {
    storeResume({ sceneId: 'supprimee' })
    const { onResumeScene } = renderHome({ scenes: [FORGERON] })
    expect(screen.queryByTestId('scene-home-resume')).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Enter' })
    expect(onResumeScene).not.toHaveBeenCalled()
  })

  it('invité : la reprise se lit, aucun bouton de création', () => {
    storeResume()
    renderHome({ scenes: [FORGERON], onCreateScene: undefined })
    expect(screen.getByTestId('scene-home-resume')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nouvelle scène/ })).toBeNull()
  })
})

describe('sceneHomeModel', () => {
  it.each([
    ["Korga l'Effritée", 'KE'],
    ["Grish T'vok", 'GT'],
    ["Zaehria Neth'Varu, La Gardienne Vertébrale", 'ZN'],
    ['Uresaïr', 'U'],
    ["L'Éthérée", 'É'],
  ])('initiales de %s → %s', (name, expected) => {
    expect(castInitials(name)).toBe(expected)
  })

  it('extrait coupé dans une didascalie : refermée', () => {
    expect(sceneExcerptView('*Il se grave la peau, un liquide…')).toEqual({
      kind: 'narration',
      text: 'Il se grave la peau, un liquide…',
    })
    expect(sceneExcerptView('Un * seul reste du texte')).toEqual({ kind: 'speech', text: 'Un * seul reste du texte' })
  })

  it('extrait : le premier passage seul, rien de ce qui suit une didascalie', () => {
    expect(sceneExcerptView('Ah. *Il sourit.* Entrez.')).toEqual({ kind: 'speech', text: 'Ah.' })
    expect(sceneExcerptView('*Il se lève.* Entrez. *Il sourit.*')).toEqual({ kind: 'narration', text: 'Il se lève.' })
  })

  it('extrait coupé dans une didascalie ouverte après la parole : pas de `*` entre « »', () => {
    expect(sceneExcerptView('Bonjour. *Il se grave…')).toEqual({ kind: 'speech', text: 'Bonjour.' })
    expect(sceneExcerptView('*Il entre.* Bonjour. *Il se grave…')).toEqual({ kind: 'narration', text: 'Il entre.' })
  })

  it('distribution : un même personnage une seule fois, rôle PJ gardé', () => {
    const fromSheet = sceneCast({
      ...SCENES[0],
      cast: [
        { name: "Grish T'vok", role: 'npc' },
        { name: 'Grish T’vok', role: 'npc' },
        { name: 'Uresaïr', role: 'npc' },
        { name: 'Uresaïr', role: 'pc' },
      ],
    })
    expect(fromSheet.map((m) => [m.name, m.role])).toEqual([
      ["Grish T'vok", 'npc'],
      ['Uresaïr', 'pc'],
    ])
    const fromSpeakers = sceneCast({ ...SCENES[0], speakers: ['Korga', 'korga ', 'Uresair', 'Uresaïr'] })
    expect(fromSpeakers.map((m) => [m.name, m.role])).toEqual([
      ['Korga', 'npc'],
      ['Uresair', 'pc'],
    ])
  })

  it('distribution : 2e PNJ en second, PJ à la fin', () => {
    const cast = sceneCast({
      ...SCENES[0],
      cast: [
        { name: 'Uresaïr', role: 'pc' },
        { name: 'A', role: 'npc' },
        { name: 'B', role: 'npc' },
      ],
    })
    expect(cast.map((m) => [m.name, m.npcIndex])).toEqual([
      ['A', 0],
      ['B', 1],
      ['Uresaïr', null],
    ])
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
