/**
 * Contraste élevé (story 14.3) : texte ≥ 7:1, bords de champ, de carte et de bouton ≥ 4,5:1. Les écarts
 * sont fusionnés sur leur thème : une clé ajoutée au thème sans son écart est mesurée telle quelle.
 */
import { describe, expect, it } from 'vitest'
import { HIGH_STROKE_MIN, HIGH_TEXT_MIN, contrast as contrastOn } from './contrast'
import { FORCED_COLORS_RULES, buildTokenSheet } from './publishTokens'
import {
  THEMED_FAMILIES,
  nightHighTokens,
  nightTokens,
  paperHighTokens,
  paperTokens,
  type ThemeTokenOverrides,
  type ThemeTokens,
} from './tokenValues'

function merge(theme: ThemeTokens, high: ThemeTokenOverrides): ThemeTokens {
  return Object.fromEntries(
    THEMED_FAMILIES.map((family) => {
      const base = theme[family]
      const change = high[family]
      return [family, typeof base === 'object' ? { ...base, ...(change as object | undefined) } : (change ?? base)]
    }),
  ) as unknown as ThemeTokens
}

const LEVELS = [
  { name: 'Nuit', normal: nightTokens as ThemeTokens, high: nightHighTokens as ThemeTokenOverrides },
  { name: 'Papier', normal: paperTokens as ThemeTokens, high: paperHighTokens as ThemeTokenOverrides },
].map(({ name, normal, high }) => ({ name, normal, high, T: merge(normal, high) }))

const TINTS = ['braise', 'cuivre', 'ocre', 'mousse', 'ardoise', 'violet', 'prune', 'cendre'] as const

describe.each(LEVELS)('$name élevé', ({ normal, high, T }) => {
  const contrast = (foreground: string, background: string, base: string = T.surface.base) =>
    contrastOn(foreground, background, base)

  it('chaque texte ≥ 7:1 sur chaque surface', () => {
    const texts = {
      ...T.text,
      accentText: T.accent.text,
      accentLight: T.accent.light,
      generatedText: T.generated.text,
      generatedSecondary: T.generated.secondary,
      ok: T.state.ok,
      okOnHeader: T.state.okOnHeader,
      pending: T.state.pending,
      error: T.state.error,
      criticalSuccess: T.state.criticalSuccess,
    }
    const surfaces = {
      base: T.surface.base,
      panel: T.surface.panel,
      node: T.surface.node,
      nodeHeader: T.surface.nodeHeader,
      canvas: T.surface.canvas,
      overlay: T.surface.canvasOverlayStrong,
      selected: T.accent.selectedBg,
      paletteSelected: T.palette.selectedBg,
      generated: T.generated.bg,
      rowHover: T.hairline.rowHover,
      subtle: T.hairline.subtle,
      pendingBg: T.state.pendingBg,
      errorTint: T.state.errorTint,
      emptyCover: T.ambiance.emptyCover,
    }
    for (const [name, color] of Object.entries(texts)) {
      for (const [surface, background] of Object.entries(surfaces)) {
        expect(contrast(color, background), `${name} / ${surface}`).toBeGreaterThanOrEqual(HIGH_TEXT_MIN)
      }
    }
  })

  it('en-tête sélectionné et lavis de lieu : textes ≥ 7:1', () => {
    for (const color of [T.text.secondary, T.text.labelOnSelected, T.text.mutedOnSelected, T.accent.light, T.accent.text, T.ui.stateErrorColor, T.ui.stateWarningColor]) {
      expect(contrast(color, T.surface.nodeHeaderSelected), color).toBeGreaterThanOrEqual(HIGH_TEXT_MIN)
    }
    for (const tint of TINTS) {
      for (const color of [T.text.secondary, T.text.label, T.text.past, T.text.pastAnswer, T.text.dialogue]) {
        expect(contrast(color, `rgba(${T.ambiance[`${tint}Wash`]}, 0.12)`), `${color} / ${tint}`).toBeGreaterThanOrEqual(HIGH_TEXT_MIN)
      }
      // Nom du lieu en teinte, sur la carte REPRENDRE et les couvertures de l'accueil (lavis Papier × 0,75).
      const strongest = T === LEVELS[1].T ? 0.105 : 0.14
      expect(contrast(T.ambiance[`${tint}Accent`], `rgba(${T.ambiance[`${tint}Wash`]}, ${strongest})`), tint).toBeGreaterThanOrEqual(HIGH_TEXT_MIN)
    }
  })

  it('palette historique, boutons pleins et initiales ≥ 7:1', () => {
    for (const color of [
      T.ui.textDefault,
      T.ui.textPrimary,
      T.ui.textSecondary,
      T.ui.textTertiary,
      T.ui.link,
      T.ui.linkHover,
      T.ui.buttonDefaultColor,
      T.ui.buttonSecondaryColor,
      T.ui.inputColor,
    ]) {
      for (const background of [
        T.ui.backgroundPrimary,
        T.ui.backgroundTertiary,
        T.ui.backgroundElevated,
        T.ui.inputBackground,
        T.ui.stateHoverBackground,
        T.ui.stateSelectedBackground,
      ]) {
        expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(HIGH_TEXT_MIN)
      }
    }
    for (const [color, background] of [
      [T.ui.stateErrorColor, T.ui.stateErrorBackground],
      [T.ui.stateSuccessColor, T.ui.stateSuccessBackground],
      [T.ui.stateInfoColor, T.ui.stateInfoBackground],
      [T.ui.stateWarningColor, T.ui.stateWarningBackground],
      [T.ui.stateLoreColor, T.ui.stateLoreBackground],
      [T.ui.buttonSelectedColor, T.ui.buttonSelectedBackground],
      [T.ui.textOnWarning, T.ui.stateWarningColor],
      [T.ui.buttonPrimaryColor, T.ui.buttonPrimaryBackground],
      [T.ui.buttonPrimaryColor, T.ui.buttonPrimaryHoverBackground],
      [T.ui.buttonPrimaryColor, T.accent.fill],
      [T.ui.buttonDangerColor, T.ui.buttonDangerBackground],
      [T.speaker.on, T.speaker.first],
      [T.speaker.on, T.speaker.second],
      [T.speaker.first, T.surface.base],
      [T.speaker.second, T.surface.base],
    ]) {
      expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(HIGH_TEXT_MIN)
    }
  })

  it('bords de champ, de carte, de bouton, focus et liens ≥ 4,5:1', () => {
    for (const [name, stroke] of Object.entries({
      control: T.control.border,
      input: T.control.inputBorder,
      select: T.control.selectBorder,
      uiInput: T.ui.inputBorder,
      uiFilet: T.ui.inputFiletBorder,
      inputFocus: T.ui.inputFocusBorder,
      focus: T.focus.ring,
      node: T.nodeBorder.default,
      nodeStrong: T.nodeBorder.strong,
      card: T.hairline.strong,
      chip: T.hairline.chip,
      keycap: T.hairline.keycap,
      dashed: T.hairline.dashed,
      palette: T.palette.border,
      uiCard: T.ui.borderPrimary,
      uiCardStrong: T.ui.borderSecondary,
      button: T.ui.buttonDefaultBorder,
      buttonHover: T.ui.buttonDefaultHoverBorder,
      secondaryButton: T.ui.buttonSecondaryBorder,
      filledButton: T.accent.fill,
      dangerButton: T.ui.buttonDangerBackground,
      selection: T.accent.base,
      edge: T.graphEdge.neutral,
      port: T.graphEdge.port,
      portOpen: T.graphEdge.portOpen,
      ...T.outcome,
    })) {
      for (const background of [T.surface.base, T.surface.panel, T.surface.canvas, T.surface.node]) {
        expect(contrast(stroke, background, background), `${name} / ${background}`).toBeGreaterThanOrEqual(HIGH_STROKE_MIN)
      }
    }
  })

  it('aucune atténuation de texte, et Jouer garde le passé plus pâle que le présent', () => {
    expect(Object.values(T.dim).every((opacity) => opacity === '1')).toBe(true)
    for (const past of [T.text.past, T.text.pastAnswer]) {
      expect(contrast(past, T.surface.base)).toBeLessThan(contrast(T.text.dialogue, T.surface.base))
    }
  })

  it('niveaux de gris distincts et ordonnés', () => {
    const ratios = [T.text.label, T.text.muted, T.text.secondary, T.text.body, T.text.strong].map((color) =>
      contrast(color, T.surface.base),
    )
    for (let i = 1; i < ratios.length; i++) expect(ratios[i]).toBeGreaterThan(ratios[i - 1])
  })

  it('ne porte que des clés du thème, toutes différentes de la valeur normale', () => {
    for (const [family, change] of Object.entries(high)) {
      const base = normal[family as keyof ThemeTokens] as unknown as Record<string, string>
      for (const [key, value] of Object.entries(change as Record<string, string>)) {
        expect(Object.keys(base), family).toContain(key)
        if (!(family === 'dim' && base[key] === '1')) expect(value, `${family}.${key}`).not.toBe(base[key])
      }
    }
  })
})

describe('feuille publiée', () => {
  it('l’élevé de Nuit passe avant Papier, qui le recouvre ; l’élevé de Papier passe en dernier', () => {
    const sheet = buildTokenSheet()
    const at = [
      ':root {',
      ':root[data-contrast="eleve"] {',
      ':root[data-theme="papier"] {',
      ':root[data-theme="papier"][data-contrast="eleve"] {',
    ].map((selector) => sheet.indexOf(`${selector}\n  --dg-accent-base`))
    expect(at.every((index) => index >= 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
  })

  it('couleurs forcées : focus, sélection, états et liens du graphe aux couleurs du système', () => {
    expect(buildTokenSheet()).toContain(FORCED_COLORS_RULES)
    for (const name of ['focus-ring', 'accent-base', 'graph-edge-neutral', 'outcome-failure', 'state-error']) {
      expect(FORCED_COLORS_RULES, name).toMatch(new RegExp(`--dg-${name}: (Highlight|CanvasText) !important`))
    }
    expect(FORCED_COLORS_RULES).toContain('[aria-checked="true"]')
    expect(FORCED_COLORS_RULES).toContain('.react-flow__node.selected')
  })
})
