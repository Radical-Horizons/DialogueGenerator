import { afterEach, expect, it, vi } from 'vitest'
import { confirmDialogueDeletion } from './dialogueDeletion'

afterEach(() => vi.restoreAllMocks())

it('dit où récupérer la scène, et jamais « irréversible »', () => {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  expect(confirmDialogueDeletion('Le passeur du lac', false)).toBe(true)
  expect(confirm).toHaveBeenLastCalledWith(
    'Supprimer le dialogue « Le passeur du lac » ? Récupérable dans Réglages › Sauvegardes si une sauvegarde la contient (chaque nuit à 4 h). Ce qui a été écrit depuis sera perdu.',
  )
  confirm.mockReturnValue(false)
  expect(confirmDialogueDeletion('Le passeur du lac', true)).toBe(false)
  expect(confirm.mock.lastCall?.[0]).toContain('Les modifications non sauvegardées seront perdues.')
  expect(confirm.mock.lastCall?.[0]).not.toMatch(/irréversible/i)
})
