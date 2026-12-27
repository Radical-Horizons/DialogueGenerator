/** Échecs de l'API tels qu'axios les rend : enveloppe `{ error: { code, message, details } }`, ou aucune réponse. */
export function apiRefusal(
  message: string,
  { status = 422, code = 'VALIDATION_ERROR', details }: { status?: number; code?: string; details?: object } = {},
): Error {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true,
    response: { status, data: { error: { code, message, details } } },
  })
}

/** Aucune réponse du serveur : « serveur injoignable ». */
export function networkFailure(): Error {
  return Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })
}
