/** Graphiques par jour (story 13.2) : jour atteint à la souris, au doigt et au clavier, tableaux, légendes. */
import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { LLMUsageStatistics } from '../../api/llmUsage'
import { UsageEvolution } from './UsageEvolution'
import { STATISTICS, usageDay } from './usageTestUtils'

const text = (element: Element | null) => (element?.textContent ?? '').replace(/\s/g, ' ')

const DURATION = 'Durée médiane par jour'
const CALLS = 'Appels et échecs par jour'
const COST = 'Coût par jour et par modèle'

const BASE: LLMUsageStatistics = {
  ...STATISTICS,
  start_date: '2026-12-09',
  end_date: '2026-12-13',
  days: [
    usageDay('2026-12-09', {
      calls_count: 2,
      success_count: 2,
      median_duration_ms: 4000,
      total_cost: 0.2,
      cost_by_model: [{ model: 'modele-a', cost: 0.2 }],
    }),
    STATISTICS.days[0],
    usageDay('2026-12-12', { calls_count: 1, error_count: 1 }),
  ],
}

const plot = (name: string) => screen.getByRole('slider', { name })
const parts = (name: string) =>
  [...plot(name).querySelectorAll('.usage__bar')].map((bar) =>
    [...bar.children].map((part) => part.getAttribute('data-part')),
  )

describe('UsageEvolution', () => {
  it('trois graphiques, dans l’ordre et avec les libellés du board', () => {
    render(<UsageEvolution statistics={BASE} />)
    const region = screen.getByRole('region', { name: 'Évolution par jour' })
    expect([...region.querySelectorAll('figcaption')].map(text)).toEqual([
      'DURÉE MÉDIANE PAR JOURVoir en tableau',
      'APPELS ET ÉCHECS PAR JOURVoir en tableau',
      'COÛT PAR JOUR ET PAR MODÈLEVoir en tableau',
    ])
    expect([...region.querySelectorAll('.usage__legend')].map(text)).toEqual([
      'Autres appels▲ Échecs',
      'modele-amodele-c',
    ])
    expect(text(region.querySelector('.usage__axis'))).toBe('9 DÉC.11 DÉC.13 DÉC.')
  })

  it('jours sans appel : ni point ni barre ; échec seul : une barre d’échec, aucun point', () => {
    render(<UsageEvolution statistics={BASE} />)
    expect(plot(DURATION).querySelectorAll('.usage__dot')).toHaveLength(2)
    expect(parts(CALLS)).toEqual([['neutral'], [], ['failure', 'neutral'], ['failure'], []])
    expect(parts(COST)).toEqual([['first'], [], ['second', 'first'], [], []])
  })

  it('au clavier : flèches, Début et Fin donnent chaque jour, lu aussi par un lecteur d’écran', async () => {
    const user = userEvent.setup()
    render(<UsageEvolution statistics={BASE} />)
    await user.tab()
    await user.tab()
    expect(plot(DURATION)).toHaveFocus()
    const reads = () => [
      text(screen.getByRole('tooltip')),
      plot(DURATION).getAttribute('aria-valuetext')!.replace(/\s/g, ' '),
    ]
    expect(reads()).toEqual(['dim. 13 décembre · aucun appel', 'dim. 13 décembre, aucun appel'])
    await user.keyboard('{ArrowRight}{ArrowLeft}')
    expect(reads()[0]).toBe('sam. 12 décembre · aucun appel réussi')
    await user.keyboard('{ArrowLeft}')
    expect(reads()).toEqual(['ven. 11 décembre · 17,9 s · 24 réussis', 'ven. 11 décembre, 17,9 s, 24 réussis'])
    expect(plot(DURATION)).toHaveAttribute('aria-valuenow', '3')
    await user.keyboard('{Home}{ArrowLeft}')
    expect(reads()[0]).toBe('mer. 9 décembre · 4,0 s · 2 réussis')
    await user.keyboard('{End}')
    expect(reads()[0]).toBe('dim. 13 décembre · aucun appel')
    await user.tab()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('à la souris le jour suit le pointeur et part avec lui ; au doigt il reste', () => {
    render(<UsageEvolution statistics={BASE} />)
    const zone = plot(CALLS)
    vi.spyOn(zone, 'getBoundingClientRect').mockReturnValue({ left: 100, width: 500 } as DOMRect)
    fireEvent.pointerMove(zone, { clientX: 350, pointerType: 'mouse' })
    expect(text(screen.getByRole('tooltip'))).toBe('ven. 11 décembre · 26 appels · 1 échec (3,8 %)')
    fireEvent.pointerLeave(zone, { pointerType: 'mouse' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    fireEvent.pointerDown(zone, { clientX: 100, pointerType: 'touch' })
    fireEvent.pointerLeave(zone, { pointerType: 'touch' })
    expect(text(screen.getByRole('tooltip'))).toBe('mer. 9 décembre · 2 appels · aucun échec')
    fireEvent.pointerMove(zone, { clientX: 900, pointerType: 'touch' })
    expect(text(screen.getByRole('tooltip'))).toContain('dim. 13 décembre')
  })

  /** Graphique de 500 px pour cinq jours, posé à 100 px du bord. */
  const measured = (name: string) => {
    const zone = plot(name)
    vi.spyOn(zone, 'getBoundingClientRect').mockReturnValue({ left: 100, width: 500 } as DOMRect)
    return zone
  }

  it('au doigt : le graphique prend le focus sur le jour touché ; un défilement efface la bulle', () => {
    render(<UsageEvolution statistics={BASE} />)
    const zone = measured(CALLS)
    const focus = vi.spyOn(zone, 'focus')
    fireEvent.pointerDown(zone, { clientX: 100, pointerType: 'touch' })
    expect(focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(zone).toHaveFocus()
    expect(text(screen.getByRole('tooltip'))).toContain('mer. 9 décembre')
    fireEvent.pointerCancel(zone, { pointerType: 'touch' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    fireEvent.pointerDown(zone, { clientX: 100, pointerType: 'touch' })
    fireEvent.blur(zone)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('la souris qui traverse ne change pas le jour choisi au clavier', () => {
    render(<UsageEvolution statistics={BASE} />)
    const zone = measured(CALLS)
    act(() => zone.focus())
    fireEvent.keyDown(zone, { key: 'Home' })
    fireEvent.pointerMove(zone, { clientX: 350, pointerType: 'mouse' })
    expect(text(screen.getByRole('tooltip'))).toContain('ven. 11 décembre')
    expect(zone).toHaveAttribute('aria-valuenow', '1')
    expect(zone.getAttribute('aria-valuetext')).toContain('mer. 9 décembre')
    fireEvent.pointerLeave(zone, { pointerType: 'mouse' })
    expect(text(screen.getByRole('tooltip'))).toContain('mer. 9 décembre')

    // Souris posée sur le graphique : la flèche part du jour choisi et montre le sien.
    fireEvent.pointerMove(zone, { clientX: 550, pointerType: 'mouse' })
    fireEvent.keyDown(zone, { key: 'ArrowRight' })
    expect(zone).toHaveAttribute('aria-valuenow', '2')
    expect(text(screen.getByRole('tooltip'))).toContain('jeu. 10 décembre')
  })

  it('plus de trois modèles : les autres ensemble, hachurés, en haut de la barre', () => {
    const cost_by_model = [5, 4, 3, 2, 1].map((cost, index) => ({ model: `modele-${index + 1}`, cost }))
    render(
      <UsageEvolution
        statistics={{ ...BASE, days: [usageDay('2026-12-11', { calls_count: 5, total_cost: 15, cost_by_model })] }}
      />,
    )
    expect(parts(COST)[2]).toEqual(['others', 'third', 'second', 'first'])
    expect(screen.getByText('Autres modèles (2)')).toBeInTheDocument()
    fireEvent.keyDown(plot(COST), { key: 'Home' })
    fireEvent.keyDown(plot(COST), { key: 'ArrowRight' })
    fireEvent.keyDown(plot(COST), { key: 'ArrowRight' })
    expect(text(screen.getByRole('tooltip'))).toBe(
      'ven. 11 décembre · 15,00 $5,00 $ modele-14,00 $ modele-23,00 $ modele-33,00 $ autres modèles',
    )
  })

  it('un modèle filtré : une couleur, sans légende', () => {
    render(<UsageEvolution statistics={{ ...BASE, model_name: 'modele-a', days: [BASE.days[0]] }} />)
    expect(parts(COST)[0]).toEqual(['first'])
    expect(document.querySelectorAll('.usage__legend')).toHaveLength(1)
  })

  it('chaque graphique en tableau : tous ses jours, du plus récent au plus ancien, atteignable au clavier', async () => {
    const user = userEvent.setup()
    render(<UsageEvolution statistics={BASE} />)
    const table = async (name: string) => {
      await user.click(screen.getByRole('button', { name: `Voir en tableau : ${name}` }))
      const region = screen.getByRole('region', { name })
      expect(region).toHaveAttribute('tabindex', '0')
      return within(region)
        .getAllByRole('row')
        .map((row) => [...row.children].map(text))
    }
    expect(await table(DURATION)).toEqual([
      ['JOUR', 'MÉDIANE', 'RÉUSSIS'],
      ['dim. 13 déc.', '—', '0'],
      ['sam. 12 déc.', '—', '0'],
      ['ven. 11 déc.', '17,9 s', '24'],
      ['jeu. 10 déc.', '—', '0'],
      ['mer. 9 déc.', '4,0 s', '2'],
    ])
    expect((await table(CALLS)).slice(0, 4)).toEqual([
      ['JOUR', 'APPELS', 'ÉCHECS', 'PART', 'INTERROMPUS'],
      ['dim. 13 déc.', '0', '0', '—', '0'],
      ['sam. 12 déc.', '1', '1', '100,0 %', '0'],
      ['ven. 11 déc.', '26', '1', '3,8 %', '1'],
    ])
    expect((await table(COST)).filter((_, index) => index === 0 || index === 3)).toEqual([
      ['JOUR', 'MODELE-A', 'MODELE-C', 'TOTAL'],
      ['ven. 11 déc.', '0,99 $', '0,22 $', '1,21 $'],
    ])
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: `Voir en graphique : ${COST}` }))
    expect(plot(COST)).toBeInTheDocument()
  })
})
