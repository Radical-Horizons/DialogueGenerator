/**
 * Diagnostics continus (story 20.14) : erreurs et avertissements calculés sur `document.nodes`.
 */
import { describe, expect, it } from 'vitest'
import { computeSceneDiagnostics, sceneHealthStatus, shortNodeId } from './sceneDiagnostics'

const NODES = [
  {
    id: 'START',
    speaker: 'Grish',
    line: 'Ah. Une présence.',
    choices: [
      {
        choiceId: 'c-test',
        text: 'Suturer sans effacer.',
        test: 'Raison+Artisanat:12',
        testCriticalFailureNode: 'n-ecrit',
        testFailureNode: 'n-disparue',
      },
      { choiceId: 'c-vide', text: '', targetNode: 'END' },
      { choiceId: 'c-ok', text: 'Répare.', targetNode: 'n-ecrit' },
    ],
  },
  {
    id: 'n-ecrit',
    title: 'Échec critique',
    speaker: 'Grish',
    line: 'Ha.',
    choices: [
      { choiceId: 'c-reliee', text: '  ', targetNode: 'n-vide' },
      { choiceId: 'c-perdue', text: '', targetNode: 'NODE_node-d281ad35450c4ed59bc5ec353aa203e8_CHOICE_4' },
    ],
  },
  { id: 'n-vide', title: 'Nouvelle réplique', speaker: 'Grish', line: '', choices: [] },
  { id: 'n-seule', title: 'Orpheline', speaker: 'Grish', line: 'Personne ne vient ici.', nextNode: 'n-absente' },
]

describe('computeSceneDiagnostics', () => {
  const diagnostics = computeSceneDiagnostics(NODES)

  it('erreurs : réponse vide reliée, cibles introuvables (réponse, issue, suite), réplique vide', () => {
    const kinds = diagnostics.errors.map((d) => `${d.kind}|${d.nodeId}|${d.choiceKey ?? '-'}`)
    expect(kinds).toEqual([
      'missing-target|START|c-test',
      'empty-linked-choice|n-ecrit|c-reliee',
      'missing-target|n-ecrit|c-perdue',
      'empty-line|n-vide|-',
      'missing-target|n-seule|-',
    ])
  })

  it('libellés, chemin court et sous-ligne de la marque', () => {
    const byId = new Map(diagnostics.errors.map((d) => [d.id, d]))
    const linked = byId.get('empty-linked-choice|n-ecrit|c-reliee')!
    expect(linked.meta).toBe('VIDE MAIS RELIÉE')
    expect(linked.sub).toBe('→ MÈNE À « Nouvelle réplique »')
    expect(linked.where).toBe('Échec critique')
    expect(linked.path).toBe('01 › É. CRIT › RÉP. 01')
    expect(linked.unlinkFields).toEqual(['targetNode'])

    const outcome = byId.get('missing-target|START|c-test|testFailureNode')!
    expect(outcome.sub).toBe('→ ÉCHEC · n-disparue · ABSENTE DE LA SCÈNE')
    expect(outcome.path).toBe('RÉP. 01')
    expect(outcome.unlinkFields).toEqual(['testFailureNode'])

    const lost = byId.get('missing-target|n-ecrit|c-perdue|targetNode')!
    expect(lost.sub).toBe('→ NODE_node-d281a…_CHOICE_4 · ABSENTE DE LA SCÈNE')

    const emptyLine = byId.get('empty-line|n-vide')!
    expect(emptyLine.label).toBe('Réplique vide')
    expect(emptyLine.path).toBe('01 › É. CRIT › 01')

    const next = byId.get('missing-target|n-seule|-|nextNode')!
    expect(next.unlinkFields).toEqual(['nextNode'])
    expect(next.path).toBeNull()
  })

  it('avertissements : réponses vides non reliées (une cible introuvable compte aussi), répliques jamais atteintes', () => {
    expect(diagnostics.emptyChoices.map((d) => d.id)).toEqual(['empty-choice|START|c-vide', 'empty-choice|n-ecrit|c-perdue'])
    expect(diagnostics.unreached.map((d) => d.nodeId)).toEqual(['n-seule'])
  })

  it('les suites et issues à écrire ne sont jamais des problèmes', () => {
    const clean = computeSceneDiagnostics([
      { id: 'START', line: 'Bonjour.', choices: [{ text: 'Oui.', targetNode: 'END' }, { text: 'Non.' }, { text: 'Test.', test: 'Force+Athlétisme:10' }] },
    ])
    expect(clean.errors).toEqual([])
    expect(sceneHealthStatus(clean)).toEqual({ tone: 'ok', label: 'AUCUN PROBLÈME' })
  })

  it('barre d’état : erreurs, sinon avertissements, sinon aucun problème', () => {
    expect(sceneHealthStatus(diagnostics)).toEqual({ tone: 'error', label: '5 ERREURS' })
    const warningsOnly = computeSceneDiagnostics([{ id: 'START', line: 'Bonjour.', choices: [{ text: '' }] }])
    expect(sceneHealthStatus(warningsOnly)).toEqual({ tone: 'pending', label: '1 AVERTISSEMENT' })
    expect(sceneHealthStatus(computeSceneDiagnostics([]))).toEqual({ tone: 'ok', label: 'AUCUN PROBLÈME' })
  })

  it('un id court reste entier', () => {
    expect(shortNodeId('n-disparue')).toBe('n-disparue')
  })
})
