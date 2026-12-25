import { describe, expect, it } from 'vitest'
import { SCENE_HOME_HREF, legacySceneHref } from './legacyRoutes'

describe('anciennes pages → scène', () => {
  it('legacySceneHref : la scène du dialogue dans la vue demandée, sinon l’Accueil', () => {
    expect(legacySceneHref('forgeron.json', 'script')).toBe('/scene?scene=forgeron&vue=script')
    expect(legacySceneHref('forgeron.json')).toBe('/scene?scene=forgeron&vue=graphe')
    expect(legacySceneHref(null, 'script')).toBe(SCENE_HOME_HREF)
    expect(legacySceneHref('', 'script')).toBe(SCENE_HOME_HREF)
  })
})
