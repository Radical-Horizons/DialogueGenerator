/**
 * Modèle pur de l'apparence (story 20.16).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  APPEARANCE_STORAGE_KEY,
  DEFAULT_APPEARANCE,
  appearanceAttributes,
  appearanceSummary,
  applyAppearanceAttributes,
  directionSizePx,
  loadLocalAppearance,
  measurePx,
  parseAppearance,
  resolveContrast,
  resolveTheme,
  saveLocalAppearance,
  scrollBehavior,
  stepFontSize,
  systemContrastHint,
  systemThemeHint,
} from './appearance'

afterEach(() => {
  localStorage.clear()
  const root = document.documentElement
  for (const name of ['data-theme', 'data-contrast', 'data-motion', 'data-density', 'data-ambiance']) root.removeAttribute(name)
  root.removeAttribute('style')
  vi.restoreAllMocks()
})

describe('parseAppearance', () => {
  it('valeur invalide : défaut champ par champ (Nuit, 19 px, 72 car., Confortable, Suivre le système)', () => {
    expect(
      parseAppearance({ theme: 'rose', fontSize: 99, measure: 70, density: 'serré', motion: 'jamais', ambiance: 'forte', contrast: 'max' }),
    ).toEqual(DEFAULT_APPEARANCE)
    expect(DEFAULT_APPEARANCE).toEqual({
      theme: 'nuit',
      contrast: 'systeme',
      fontSize: 19,
      measure: 72,
      density: 'confort',
      motion: 'systeme',
      ambiance: 'pleine',
    })
  })

  it('ambiance : Pleine par défaut (réglage d’avant 20.20 compris), Réduite et Aucune relues', () => {
    expect(parseAppearance({ theme: 'papier' }).ambiance).toBe('pleine')
    expect(parseAppearance({ ambiance: 'reduite' }).ambiance).toBe('reduite')
    expect(parseAppearance({ ambiance: 'aucune' }).ambiance).toBe('aucune')
  })

  it('contraste (story 14.3) : absent ou inconnu, « Suivre le système », autres réglages intacts', () => {
    expect(parseAppearance({ theme: 'papier', measure: 80 })).toEqual({
      ...DEFAULT_APPEARANCE,
      theme: 'papier',
      measure: 80,
      contrast: 'systeme',
    })
    expect(parseAppearance({ contrast: 'fort', density: 'compact' })).toEqual({ ...DEFAULT_APPEARANCE, density: 'compact' })
    expect(parseAppearance({ contrast: 'eleve' }).contrast).toBe('eleve')
    expect(parseAppearance({ contrast: 'normal' }).contrast).toBe('normal')
  })

  it('garde les champs valides à côté des invalides', () => {
    expect(parseAppearance({ theme: 'papier', fontSize: 99, measure: 80 })).toEqual({
      ...DEFAULT_APPEARANCE,
      theme: 'papier',
      measure: 80,
    })
  })

  it('accepte les bornes, refuse les décimales et les chaînes', () => {
    expect(parseAppearance({ fontSize: 16 }).fontSize).toBe(16)
    expect(parseAppearance({ fontSize: 24 }).fontSize).toBe(24)
    expect(parseAppearance({ fontSize: 18.5 }).fontSize).toBe(19)
    expect(parseAppearance({ fontSize: '20' }).fontSize).toBe(19)
  })

  it('ni objet ni tableau : tout au défaut', () => {
    for (const value of [null, undefined, 'papier', 12, ['papier']]) {
      expect(parseAppearance(value)).toEqual(DEFAULT_APPEARANCE)
    }
  })
})

describe('taille, mesure, thème', () => {
  it('A− à 16 et A+ à 24 : la valeur ne bouge pas', () => {
    expect(stepFontSize(16, -1)).toBe(16)
    expect(stepFontSize(24, 1)).toBe(24)
    expect(stepFontSize(19, 1)).toBe(20)
  })

  it('72 caractères à 19 px = la colonne de 640 px d’avant la story', () => {
    expect(measurePx(72, 19)).toBe(640)
    expect(measurePx(64, 19)).toBeLessThan(640)
    expect(measurePx(80, 19)).toBeGreaterThan(640)
    expect(measurePx(72, 24)).toBeGreaterThan(measurePx(72, 19))
  })

  it('didascalie : 15 px à 19 px', () => {
    expect(directionSizePx(19)).toBe(15)
    expect(directionSizePx(24)).toBe(19)
  })

  it('« Suivre le système » suit la préférence de couleur', () => {
    expect(resolveTheme('systeme', true)).toBe('nuit')
    expect(resolveTheme('systeme', false)).toBe('papier')
    expect(resolveTheme('papier', true)).toBe('papier')
  })

  it('contraste : seul « Suivre le système » suit la préférence', () => {
    expect(resolveContrast('systeme', true)).toBe('eleve')
    expect(resolveContrast('systeme', false)).toBe('normal')
    expect(resolveContrast('normal', true)).toBe('normal')
    expect(resolveContrast('eleve', false)).toBe('eleve')
  })

  it('résumés mono', () => {
    expect(systemContrastHint(true)).toBe('ÉLEVÉ EN CE MOMENT')
    expect(systemContrastHint(false)).toBe('NORMAL EN CE MOMENT')
    expect(appearanceSummary(DEFAULT_APPEARANCE, 'nuit')).toBe('NUIT · AMBIANCE PLEINE')
    expect(appearanceSummary({ ...DEFAULT_APPEARANCE, ambiance: 'reduite' }, 'papier')).toBe('PAPIER · AMBIANCE RÉDUITE')
    expect(systemThemeHint(false)).toBe('PAPIER EN CE MOMENT')
  })
})

describe('application sur <html>', () => {
  it('pose thème, mouvement, densité, ambiance et variables de lecture ; retire la pose provisoire d’index.html', () => {
    const root = document.documentElement
    root.style.colorScheme = 'light'
    applyAppearanceAttributes(
      root,
      appearanceAttributes(
        { theme: 'papier', contrast: 'systeme', fontSize: 21, measure: 80, density: 'compact', motion: 'reduire', ambiance: 'aucune' },
        { dark: true, highContrast: true },
      ),
    )
    expect(root.getAttribute('data-ambiance')).toBe('aucune')
    expect(root.getAttribute('data-theme')).toBe('papier')
    expect(root.getAttribute('data-contrast')).toBe('eleve')
    expect(root.getAttribute('data-motion')).toBe('reduce')
    expect(root.getAttribute('data-density')).toBe('compact')
    expect(root.style.getPropertyValue('--dg-reading-size')).toBe('21px')
    expect(root.style.getPropertyValue('--dg-reading-direction-size')).toBe('17px')
    expect(root.style.getPropertyValue('--dg-reading-measure')).toBe(`${measurePx(80, 21)}px`)
    expect(root.style.colorScheme).toBe('')
  })

  it('mouvement réduit : défilement instantané', () => {
    const root = document.documentElement
    root.setAttribute('data-motion', 'reduce')
    expect(scrollBehavior()).toBe('auto')
    root.setAttribute('data-motion', 'system')
    expect(scrollBehavior()).toBe('smooth')
  })
})

describe('copie locale', () => {
  it('aller-retour, et valeur stockée invalide relue au défaut', () => {
    const appearance = { ...DEFAULT_APPEARANCE, theme: 'papier' as const }
    saveLocalAppearance(appearance)
    expect(loadLocalAppearance()).toEqual(appearance)
    localStorage.setItem(APPEARANCE_STORAGE_KEY, '{pas du json')
    expect(loadLocalAppearance()).toEqual(DEFAULT_APPEARANCE)
  })

  it('stockage refusé : défaut, sans erreur', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('refusé')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refusé')
    })
    expect(loadLocalAppearance()).toEqual(DEFAULT_APPEARANCE)
    expect(() => saveLocalAppearance(DEFAULT_APPEARANCE)).not.toThrow()
  })
})
