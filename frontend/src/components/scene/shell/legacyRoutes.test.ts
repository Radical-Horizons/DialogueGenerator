import { describe, expect, it } from 'vitest'
import { LEGACY_ROUTES, SCENE_HOME_HREF, legacySceneHref } from './legacyRoutes'

describe('anciennes pages → scène', () => {
  it('la page Générer redirige vers la vue Script (story 20.11, lot D)', () => {
    expect(LEGACY_ROUTES.find((entry) => entry.route === '/ (onglet Générer)')).toMatchObject({
      target: { kind: 'view', view: 'script' },
      redirectStory: '20.11',
      redirectActive: true,
    })
  })

  it('les sections Éditer et Graphe de `/` redirigent vers le Script et le Graphe (story 20.15)', () => {
    expect(LEGACY_ROUTES.find((entry) => entry.route === '/?section=edition (onglet Éditer)')).toMatchObject({
      target: { kind: 'view', view: 'script' },
      redirectStory: '20.15',
      redirectActive: true,
    })
    expect(LEGACY_ROUTES.find((entry) => entry.route === '/?section=graph (onglet Graphe)')).toMatchObject({
      target: { kind: 'view', view: 'graphe' },
      redirectStory: '20.15',
      redirectActive: true,
    })
  })

  it('legacySceneHref :la scène du dialogue dans la vue demandée, sinon l’Accueil', () => {
    expect(legacySceneHref('forgeron.json', 'script')).toBe('/scene?scene=forgeron&vue=script')
    expect(legacySceneHref('forgeron.json')).toBe('/scene?scene=forgeron&vue=graphe')
    expect(legacySceneHref(null, 'script')).toBe(SCENE_HOME_HREF)
    expect(legacySceneHref('', 'script')).toBe(SCENE_HOME_HREF)
  })
})
