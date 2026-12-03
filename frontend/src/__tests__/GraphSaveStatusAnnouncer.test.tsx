/**
 * Story 18.8 — annonces de l'état d'enregistrement au lecteur d'écran.
 */
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GraphSaveStatusAnnouncer,
  SAVE_STATUS_ANNOUNCE_DELAY_MS,
} from '../components/graph/GraphSaveStatusAnnouncer'
import { useGraphStore } from '../store/graphStore'

const savedAt = new Date(2026, 11, 3, 11, 24).getTime()

function setStore(patch: Parameters<typeof useGraphStore.setState>[0]) {
  act(() => {
    useGraphStore.setState(patch)
  })
}

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

const polite = () => screen.getByTestId('graph-save-status-announcer')
const alertRegion = () => screen.getByTestId('graph-save-status-alert')

describe('GraphSaveStatusAnnouncer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useGraphStore.getState().resetGraph()
    useGraphStore.setState({ documentId: 'doc-1', lastSavedAt: savedAt })
  })

  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  })

  it('régions : status polite et alert', () => {
    render(<GraphSaveStatusAnnouncer />)
    expect(polite()).toHaveAttribute('role', 'status')
    expect(polite()).toHaveAttribute('aria-live', 'polite')
    expect(alertRegion()).toHaveAttribute('role', 'alert')
  })

  it('une rafale de frappes enregistrées n’annonce rien', () => {
    render(<GraphSaveStatusAnnouncer />)
    for (let i = 0; i < 5; i += 1) {
      setStore({ hasUnsavedChanges: true })
      advance(50)
      setStore({ isSaving: true, hasUnsavedChanges: false })
      advance(200)
      setStore({ isSaving: false, lastSavedAt: savedAt + i * 1000 })
      advance(300)
    }
    advance(SAVE_STATUS_ANNOUNCE_DELAY_MS * 2)
    expect(polite()).toHaveTextContent('')
    expect(alertRegion()).toHaveTextContent('')
  })

  it('hors ligne : annoncé après 1,5 s de stabilité, pas avant, et une seule fois', () => {
    render(<GraphSaveStatusAnnouncer />)
    setStore({ syncStatus: 'offline', lastSaveError: 'Network Error' })
    advance(SAVE_STATUS_ANNOUNCE_DELAY_MS - 100)
    expect(polite()).toHaveTextContent('')
    advance(100)
    expect(polite()).toHaveTextContent('Hors ligne — modifications gardées')

    const node = polite().firstChild
    // Relance hors ligne qui échoue à nouveau : le même état ne se répète pas.
    setStore({ isSaving: true })
    advance(300)
    setStore({ isSaving: false })
    advance(SAVE_STATUS_ANNOUNCE_DELAY_MS * 2)
    expect(polite().firstChild).toBe(node)
  })

  it('retour du réseau : « Enregistré à hh:mm » après une annonce hors ligne', () => {
    render(<GraphSaveStatusAnnouncer />)
    setStore({ syncStatus: 'offline' })
    advance(SAVE_STATUS_ANNOUNCE_DELAY_MS)
    setStore({ syncStatus: 'synced', isSaving: false, lastSavedAt: savedAt })
    advance(SAVE_STATUS_ANNOUNCE_DELAY_MS)
    expect(polite()).toHaveTextContent('Enregistré à 11:24')
  })

  it('navigator.onLine faux + événement offline : annoncé sans autre rendu', () => {
    render(<GraphSaveStatusAnnouncer />)
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    advance(SAVE_STATUS_ANNOUNCE_DELAY_MS)
    expect(polite()).toHaveTextContent('Hors ligne — modifications gardées')
  })

  it('erreur : alerte immédiate avec le message, sans doublon', () => {
    render(<GraphSaveStatusAnnouncer />)
    setStore({ syncStatus: 'error', lastSaveError: 'Accès refusé' })
    expect(alertRegion()).toHaveTextContent("Échec d'enregistrement : Accès refusé")
    const node = alertRegion().firstChild

    setStore({ syncStatus: 'synced', lastSaveError: null, isSaving: true })
    advance(100)
    setStore({ syncStatus: 'error', lastSaveError: 'Accès refusé', isSaving: false })
    expect(alertRegion().firstChild).toBe(node)
    expect(polite()).toHaveTextContent('')
  })

  it('changement de dialogue : la mémoire des annonces repart de zéro', () => {
    render(<GraphSaveStatusAnnouncer />)
    setStore({ syncStatus: 'error', lastSaveError: 'Accès refusé' })
    const first = alertRegion().firstChild
    setStore({ documentId: 'doc-2', syncStatus: 'synced', lastSaveError: null })
    setStore({ syncStatus: 'error', lastSaveError: 'Accès refusé' })
    expect(alertRegion()).toHaveTextContent("Échec d'enregistrement : Accès refusé")
    expect(alertRegion().firstChild).not.toBe(first)
  })

  it('sans dialogue ouvert : rien', () => {
    useGraphStore.getState().resetGraph()
    render(<GraphSaveStatusAnnouncer />)
    setStore({ syncStatus: 'error', lastSaveError: 'x' })
    expect(alertRegion()).toHaveTextContent('')
  })
})
