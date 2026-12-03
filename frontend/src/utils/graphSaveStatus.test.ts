import { describe, it, expect } from 'vitest'
import {
  deriveGraphSaveStatus,
  isNetworkSaveError,
  saveStatusAnnouncement,
  type GraphSaveStatusInput,
} from './graphSaveStatus'

const savedAt = new Date(2026, 11, 3, 11, 24).getTime()

const idle: GraphSaveStatusInput = {
  syncStatus: 'synced',
  isSaving: false,
  hasUnsavedChanges: false,
  lastSavedAt: null,
  lastSaveError: null,
  online: true,
  journalAvailable: true,
}

describe('deriveGraphSaveStatus — matrice 18.8', () => {
  it('repos après chargement : ENREGISTRÉ sans heure', () => {
    const s = deriveGraphSaveStatus(idle)
    expect(s.kind).toBe('saved')
    expect(s.label).toBe('ENREGISTRÉ')
  })

  it.each([
    ['frappe en attente', { hasUnsavedChanges: true }],
    ['envoi en cours', { isSaving: true }],
  ])('%s : ENREGISTREMENT…', (_name, patch) => {
    const s = deriveGraphSaveStatus({ ...idle, lastSavedAt: savedAt, ...patch })
    expect(s.kind).toBe('saving')
    expect(s.label).toBe('ENREGISTREMENT…')
  })

  it('acquittement : ENREGISTRÉ · hh:mm', () => {
    const s = deriveGraphSaveStatus({ ...idle, lastSavedAt: savedAt })
    expect(s.label).toBe('ENREGISTRÉ · 11:24')
    expect(s.clock).toBe('11:24')
  })

  it.each([
    ['coupure réseau', { syncStatus: 'offline' as const, isSaving: true }],
    ['navigator.onLine faux', { online: false, hasUnsavedChanges: true }],
  ])('%s : HORS LIGNE — MODIFICATIONS GARDÉES', (_name, patch) => {
    const s = deriveGraphSaveStatus({ ...idle, ...patch })
    expect(s.kind).toBe('offline')
    expect(s.label).toBe('HORS LIGNE — MODIFICATIONS GARDÉES')
  })

  it('sans journal local (story 20.28) : HORS LIGNE — NON ENREGISTRÉ, la saisie ne survit pas à l’onglet', () => {
    const s = deriveGraphSaveStatus({ ...idle, syncStatus: 'offline', journalAvailable: false })
    expect(s.kind).toBe('offline')
    expect(s.label).toBe('HORS LIGNE — NON ENREGISTRÉ')
    expect(s.detail).toContain("restent dans cet onglet tant qu'il est ouvert")
    expect(saveStatusAnnouncement(s, null)).toBe('Hors ligne — non enregistré')
  })

  it('journal indisponible mais en ligne : rien ne change', () => {
    const s = deriveGraphSaveStatus({ ...idle, lastSavedAt: savedAt, journalAvailable: false })
    expect(s.label).toBe('ENREGISTRÉ · 11:24')
  })

  it('erreur : libellé fixe, message serveur en détail', () => {
    const s = deriveGraphSaveStatus({ ...idle, syncStatus: 'error', lastSaveError: 'Dialogue supprimé' })
    expect(s.kind).toBe('error')
    expect(s.label).toBe("ÉCHEC D'ENREGISTREMENT")
    expect(s.detail).toBe('Dialogue supprimé')
  })

  it('erreur de validation sans message : reste une erreur, avec un détail générique', () => {
    const s = deriveGraphSaveStatus({ ...idle, syncStatus: 'error', hasUnsavedChanges: true })
    expect(s.kind).toBe('error')
    expect(s.detail).toBeTruthy()
  })

  it('l’erreur prime sur le hors-ligne du navigateur', () => {
    expect(deriveGraphSaveStatus({ ...idle, syncStatus: 'error', online: false }).kind).toBe('error')
  })
})

describe('saveStatusAnnouncement', () => {
  const saved = deriveGraphSaveStatus({ ...idle, lastSavedAt: savedAt })

  it('rien pendant l’enregistrement', () => {
    expect(saveStatusAnnouncement(deriveGraphSaveStatus({ ...idle, isSaving: true }), null)).toBeNull()
  })

  it('« Enregistré » seulement en sortie de hors-ligne ou d’erreur', () => {
    expect(saveStatusAnnouncement(saved, null)).toBeNull()
    expect(saveStatusAnnouncement(saved, 'saved')).toBeNull()
    expect(saveStatusAnnouncement(saved, 'offline')).toBe('Enregistré à 11:24')
    expect(saveStatusAnnouncement(saved, 'error')).toBe('Enregistré à 11:24')
  })

  it('hors ligne et erreur', () => {
    expect(saveStatusAnnouncement(deriveGraphSaveStatus({ ...idle, online: false }), null)).toBe(
      'Hors ligne — modifications gardées',
    )
    const error = deriveGraphSaveStatus({ ...idle, syncStatus: 'error', lastSaveError: 'Refusé' })
    expect(saveStatusAnnouncement(error, null)).toBe("Échec d'enregistrement : Refusé")
  })
})

describe('isNetworkSaveError', () => {
  it.each([
    [new TypeError('Failed to fetch'), true],
    [new TypeError('NetworkError when attempting to fetch resource.'), true],
    [new TypeError('Load failed'), true],
    [new TypeError('Cannot read properties of undefined'), false],
    [{ code: 'ERR_NETWORK', message: 'Network Error' }, true],
    [{ code: 'ECONNABORTED' }, true],
    [{ response: { status: 500 } }, false],
    [{ response: { status: 502 }, code: 'ERR_BAD_RESPONSE' }, false],
    [new Error('Aucun document canonique chargé'), false],
    [null, false],
  ])('%o → %s', (error, expected) => {
    expect(isNetworkSaveError(error)).toBe(expected)
  })
})
