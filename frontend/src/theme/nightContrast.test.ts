/**
 * Nuit au contraste normal (story 14.3) : chaque texte ≥ 4,5:1 sur les fonds où il s'écrit, champs,
 * liens et focus ≥ 3:1, niveaux de gris distincts.
 */
import { describe, expect, it } from 'vitest'
import { STROKE_MIN, TEXT_MIN, contrast as contrastOn } from './contrast'
import { nightTokens as N } from './tokenValues'

const contrast = (foreground: string, background: string, base: string = N.surface.base) =>
  contrastOn(foreground, background, base)

const TINTS = ['braise', 'cuivre', 'ocre', 'mousse', 'ardoise', 'violet', 'prune', 'cendre'] as const

describe('Nuit — textes', () => {
  const texts = {
    strong: N.text.strong,
    body: N.text.body,
    row: N.text.row,
    dialogue: N.text.dialogue,
    secondary: N.text.secondary,
    muted: N.text.muted,
    label: N.text.label,
    placeholder: N.text.placeholder,
    accentText: N.accent.text,
    accentLight: N.accent.light,
    generatedText: N.generated.text,
    generatedSecondary: N.generated.secondary,
    ok: N.state.ok,
    pending: N.state.pending,
    error: N.state.error,
    criticalSuccess: N.state.criticalSuccess,
  }
  const surfaces = {
    base: N.surface.base,
    panel: N.surface.panel,
    node: N.surface.node,
    nodeHeader: N.surface.nodeHeader,
    canvas: N.surface.canvas,
    overlay: N.surface.canvasOverlayStrong,
    selected: N.accent.selectedBg,
    generated: N.generated.bg,
    rowHover: N.hairline.rowHover,
    subtle: N.hairline.subtle,
    pendingBg: N.state.pendingBg,
    errorTint: N.state.errorTint,
  }

  it.each(Object.entries(texts))('%s ≥ 4,5:1 sur chaque surface', (_name, color) => {
    for (const [surface, background] of Object.entries(surfaces)) {
      expect(contrast(color, background), surface).toBeGreaterThanOrEqual(TEXT_MIN)
    }
  })

  it('rangée choisie de la palette, posée sur une carte', () => {
    for (const color of [N.text.strong, N.text.row, N.text.secondary, N.text.muted, N.text.label]) {
      expect(contrast(color, N.palette.selectedBg, N.surface.node), color).toBeGreaterThanOrEqual(TEXT_MIN)
    }
  })

  it('en-tête sélectionné : textes, étiquettes et états', () => {
    for (const color of [
      N.text.secondary,
      N.text.labelOnSelected,
      N.text.mutedOnSelected,
      N.accent.light,
      N.accent.text,
      N.ui.stateErrorColor,
      N.ui.stateWarningColor,
      N.state.error,
    ]) {
      expect(contrast(color, N.surface.nodeHeaderSelected), color).toBeGreaterThanOrEqual(TEXT_MIN)
    }
  })

  it('« RÉUSSITE » sur l’en-tête d’une carte', () => {
    expect(contrast(N.state.okOnHeader, N.surface.nodeHeader)).toBeGreaterThanOrEqual(TEXT_MIN)
  })

  it('Jouer : une réplique passée est plus pâle que la courante, sans passer sous 4,5:1, lavis compris', () => {
    for (const past of [N.text.past, N.text.pastAnswer]) {
      expect(contrast(past, N.surface.base)).toBeLessThan(contrast(N.text.dialogue, N.surface.base))
      for (const tint of TINTS) {
        expect(contrast(past, `rgba(${N.ambiance[`${tint}Wash`]}, 0.09)`), tint).toBeGreaterThanOrEqual(TEXT_MIN)
      }
    }
  })

  it.each(TINTS)('%s : étiquette sur le halo de lecture', (tint) => {
    expect(contrast(N.text.label, `rgba(${N.ambiance[`${tint}Wash`]}, 0.09)`)).toBeGreaterThanOrEqual(TEXT_MIN)
  })

  it('palette historique (`theme.ts`) : textes sur les fonds, couleurs d’état sur leur fond, boutons', () => {
    for (const color of [N.ui.textDefault, N.ui.textPrimary, N.ui.textSecondary, N.ui.textTertiary, N.ui.link, N.ui.inputColor]) {
      for (const background of [
        N.ui.backgroundPrimary,
        N.ui.backgroundTertiary,
        N.ui.backgroundElevated,
        N.ui.inputBackground,
        N.ui.stateHoverBackground,
      ]) {
        expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(TEXT_MIN)
      }
    }
    for (const [color, background] of [
      [N.ui.stateErrorColor, N.ui.stateErrorBackground],
      [N.ui.stateSuccessColor, N.ui.stateSuccessBackground],
      [N.ui.stateInfoColor, N.ui.stateInfoBackground],
      [N.ui.stateWarningColor, N.ui.stateWarningBackground],
      [N.ui.stateLoreColor, N.ui.stateLoreBackground],
      [N.ui.buttonSelectedColor, N.ui.buttonSelectedBackground],
      [N.ui.textOnWarning, N.ui.stateWarningColor],
      [N.ui.buttonPrimaryColor, N.ui.buttonPrimaryBackground],
      [N.ui.buttonPrimaryColor, N.ui.buttonPrimaryHoverBackground],
      [N.ui.buttonPrimaryColor, N.accent.fill],
      [N.ui.buttonDangerColor, N.ui.buttonDangerBackground],
      [N.speaker.on, N.speaker.first],
      [N.speaker.on, N.speaker.second],
    ]) {
      expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(TEXT_MIN)
    }
  })

  it('atténuations hors mode Focus : le texte le plus discret du bloc garde 4,5:1', () => {
    const faded = (color: string, opacity: string) =>
      `${color}${Math.round(Number(opacity) * 255).toString(16).padStart(2, '0')}`
    for (const color of [N.text.label, N.text.muted, N.text.secondary]) {
      expect(contrast(faded(color, N.dim.rejected), N.surface.base), color).toBeGreaterThanOrEqual(TEXT_MIN)
      expect(contrast(faded(color, N.dim.idleFilter), N.surface.base), color).toBeGreaterThanOrEqual(TEXT_MIN)
    }
    expect(contrast(faded(N.text.secondary, N.dim.row), N.ui.backgroundElevated)).toBeGreaterThanOrEqual(TEXT_MIN)
  })
})

describe('Nuit — traits', () => {
  it('bord de champ, liste, liens, ports et focus ≥ 3:1', () => {
    for (const stroke of [
      N.control.inputBorder,
      N.control.selectBorder,
      N.ui.inputBorder,
      N.ui.inputFiletBorder,
      N.graphEdge.neutral,
      N.graphEdge.port,
      N.graphEdge.portOpen,
      N.focus.ring,
      N.ui.inputFocusBorder,
      ...Object.values(N.outcome),
    ]) {
      for (const background of [N.surface.base, N.surface.canvas, N.surface.panel]) {
        expect(contrast(stroke, background, background), `${stroke} / ${background}`).toBeGreaterThanOrEqual(STROKE_MIN)
      }
    }
  })
})

describe('Nuit — niveaux de gris', () => {
  it('restent distincts et ordonnés : étiquette, atténué, secondaire, rangée, corps, fort', () => {
    const levels = [N.text.label, N.text.muted, N.text.secondary, N.text.row, N.text.body, N.text.strong]
    const ratios = levels.map((color) => contrast(color, N.surface.base))
    for (let i = 1; i < ratios.length; i++) expect(ratios[i], levels[i]).toBeGreaterThan(ratios[i - 1])
  })
})
