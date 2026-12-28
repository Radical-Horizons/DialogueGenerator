/**
 * Un téléchargement refusé arrive en blob, corps d'erreur compris : l'auteur doit lire les erreurs
 * du serveur (schéma Unity), pas « erreur 422 ».
 */
import { AxiosError, type AxiosAdapter } from 'axios'
import { afterEach, expect, it } from 'vitest'
import { refusedExportIssues } from '../utils/graphApiErrors'
import { downloadUnityDialogue } from './dialogues'
import apiClient from './client'

const initialAdapter = apiClient.defaults.adapter

afterEach(() => {
  apiClient.defaults.adapter = initialAdapter
})

function refuseWith(data: Blob) {
  const adapter: AxiosAdapter = async (config) => {
    const response = { status: 422, data, statusText: '', headers: {}, config }
    throw new AxiosError('HTTP 422', 'ERR_BAD_REQUEST', config, null, response)
  }
  apiClient.defaults.adapter = adapter
}

it('relit en JSON le refus d’un téléchargement', async () => {
  const body = { error: { message: 'Refusé', details: { validation_errors: ['id invalide'] } } }
  refuseWith(new Blob([JSON.stringify(body)], { type: 'application/json' }))
  const error = await downloadUnityDialogue('scene_a').catch((err: unknown) => err)
  expect(refusedExportIssues(error)).toMatchObject([{ message: 'id invalide' }])
})

it('laisse tel quel un corps qui n’est pas du JSON', async () => {
  refuseWith(new Blob(['<html>'], { type: 'text/html' }))
  const error = (await downloadUnityDialogue('scene_a').catch((err: unknown) => err)) as AxiosError
  expect(error.response?.data).toBeInstanceOf(Blob)
})
