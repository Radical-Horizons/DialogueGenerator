/**
 * Thème Papier (story 20.16) : contrastes du README § 10 et de chaque paire texte/fond employée,
 * parité des clés avec Nuit, et aucune `var(--dg-…)` du code sans sa variable publiée.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DENSITY_RULES, tokenVarName } from './publishTokens'
import { THEMED_FAMILIES, nightTokens, paperTokens } from './tokenValues'

type Rgba = [number, number, number, number]

function parseColor(value: string): Rgba {
  const hex = value.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i)
  if (hex) {
    const n = parseInt(hex[1], 16)
    const a = hex[2] ? parseInt(hex[2], 16) / 255 : 1
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a]
  }
  const rgba = value.match(/^rgba?\(([^)]+)\)$/)
  if (rgba) {
    const [r, g, b, a = '1'] = rgba[1].split(',').map((part) => part.trim())
    return [Number(r), Number(g), Number(b), Number(a)]
  }
  throw new Error(`couleur illisible : ${value}`)
}

/** Couleur translucide posée sur un fond opaque. */
function over(top: string, under: string): [number, number, number] {
  const [r, g, b, a] = parseColor(top)
  const [br, bg, bb] = parseColor(under)
  return [r * a + br * (1 - a), g * a + bg * (1 - a), b * a + bb * (1 - a)]
}

function luminance([r, g, b]: [number, number, number]): number {
  const channel = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

export function contrast(foreground: string, background: string, base: string = paperTokens.surface.base): number {
  const bg = over(background, base)
  const fg = over(foreground, `rgb(${bg.join(',')})`)
  const [l1, l2] = [luminance(fg), luminance(bg)].sort((a, b) => b - a)
  return (l1 + 0.05) / (l2 + 0.05)
}

const P = paperTokens
const TEXT = 4.5
const STROKE = 3

describe('Papier — paires du README § 10', () => {
  it.each([
    ['texte fort', P.text.strong, 15.7],
    ['corps', P.text.body, 13.0],
    ['réplique', P.text.dialogue, 15.2],
    ['secondaire', P.text.secondary, 6.4],
    ['atténué', P.text.muted, 5.9],
    ['étiquette', P.text.label, 5.1],
    ['accent', P.accent.base, 5.3],
    ['validé', P.state.ok, 4.8],
    ['à valider', P.state.pending, 4.9],
    ['erreur', P.state.error, 5.3],
  ])('%s sur le fond : au moins la valeur annoncée', (_role, color, announced) => {
    const ratio = contrast(color, P.surface.base)
    expect(ratio).toBeGreaterThanOrEqual(TEXT)
    expect(ratio).toBeGreaterThanOrEqual(announced - 0.1)
  })

  it('texte blanc du bouton plein : 5,9:1', () => {
    expect(contrast('#ffffff', P.accent.fill)).toBeGreaterThanOrEqual(5.8)
    expect(contrast(P.ui.buttonPrimaryColor, P.ui.buttonPrimaryBackground)).toBeGreaterThanOrEqual(TEXT)
  })

  it('contour de champ ≥ 3:1', () => {
    expect(contrast(P.control.inputBorder, P.surface.base)).toBeGreaterThanOrEqual(STROKE)
    expect(contrast(P.control.inputBorder, P.surface.panel)).toBeGreaterThanOrEqual(STROKE)
  })

  it('anneau de focus ≥ 3:1 sur fond, carte et en-tête de carte sélectionnée', () => {
    for (const background of [P.surface.base, P.surface.panel, P.surface.nodeHeader, P.surface.nodeHeaderSelected, P.surface.canvas]) {
      expect(contrast(P.focus.ring, background), background).toBeGreaterThanOrEqual(STROKE)
    }
  })

  it('sur le relief, texte fort, corps et secondaire tiennent 4,5:1', () => {
    for (const color of [P.text.strong, P.text.body, P.text.secondary, P.text.dialogue]) {
      expect(contrast(color, P.surface.nodeHeader), color).toBeGreaterThanOrEqual(TEXT)
    }
  })

  it('point de locuteur (trait porteur de sens) ≥ 3:1', () => {
    expect(contrast(P.speaker.first, P.surface.base)).toBeGreaterThanOrEqual(STROKE)
    expect(contrast(P.speaker.second, P.surface.base)).toBeGreaterThanOrEqual(STROKE)
  })

  it('initiales sur la couleur d’un locuteur ≥ 4,5:1, dans les deux thèmes', () => {
    for (const background of [P.speaker.first, P.speaker.second]) {
      expect(contrast(P.speaker.on, background), background).toBeGreaterThanOrEqual(TEXT)
    }
    const N = nightTokens
    for (const background of [N.speaker.first, N.speaker.second]) {
      expect(contrast(N.speaker.on, background, N.surface.base), background).toBeGreaterThanOrEqual(TEXT)
    }
  })
})

describe('Graphiques de l’usage (story 13.2)', () => {
  it.each([
    ['Nuit', nightTokens],
    ['Papier', paperTokens],
  ])('%s : chaque couleur ≥ 3:1 sur le fond', (_theme, tokens) => {
    for (const color of [...Object.values(tokens.chart), tokens.text.secondary]) {
      expect(contrast(color, tokens.surface.base, tokens.surface.base), color).toBeGreaterThanOrEqual(STROKE)
    }
  })
})

describe('Papier — teintes de lieu (story 20.20)', () => {
  const TINTS = ['braise', 'cuivre', 'ocre', 'mousse', 'ardoise', 'violet', 'prune', 'cendre'] as const
  const accent = (tint: (typeof TINTS)[number]) => P.ambiance[`${tint}Accent`]
  const wash = (tint: (typeof TINTS)[number], alpha: number) => `rgba(${P.ambiance[`${tint}Wash`]}, ${alpha})`

  it.each(TINTS)('%s : accent ≥ 4,5:1 sur le fond', (tint) => {
    expect(contrast(accent(tint), P.surface.base)).toBeGreaterThanOrEqual(TEXT)
  })

  it.each(TINTS)('%s : point ≥ 3:1 sur le lavis le plus fort du bandeau (0,16 × 0,75)', (tint) => {
    expect(contrast(accent(tint), wash(tint, 0.12))).toBeGreaterThanOrEqual(STROKE)
  })

  it.each(TINTS)('%s : le lavis Papier reprend l’accent (clarté 0,50)', (tint) => {
    const [r, g, b] = parseColor(accent(tint))
    expect(P.ambiance[`${tint}Wash`]).toBe(`${r}, ${g}, ${b}`)
  })

  it.each(TINTS)('%s : texte courant ≥ 4,5:1 sur le lavis le plus fort (bord droit du bandeau)', (tint) => {
    for (const color of [P.text.strong, P.text.body, P.text.dialogue, P.text.secondary, P.text.muted]) {
      expect(contrast(color, wash(tint, 0.12)), color).toBeGreaterThanOrEqual(TEXT)
    }
  })

  /*
   * Halo de lecture (0,0675 au plus) : les libellés y restent en `text.label`. Sur le bandeau, ils
   * passent en `text.secondary` (describe suivant) : `label` tomberait à 4,3:1 au bord droit (0,12).
   */
  it.each(TINTS)('%s : libellé mono ≥ 4,5:1 sur le halo de lecture et la gauche du bandeau', (tint) => {
    expect(contrast(P.text.label, wash(tint, 0.0675))).toBeGreaterThanOrEqual(TEXT)
    expect(contrast(P.text.label, wash(tint, 0.09))).toBeGreaterThanOrEqual(TEXT)
  })
})

describe('Lavis du bandeau : libellés en `text.secondary` (story 20.20)', () => {
  const TINTS = ['braise', 'cuivre', 'ocre', 'mousse', 'ardoise', 'violet', 'prune', 'cendre'] as const
  const themes = [
    { name: 'Nuit', tokens: nightTokens, peak: 0.16 },
    { name: 'Papier', tokens: paperTokens, peak: 0.12 },
  ] as const

  // `text.label` et `text.muted` y tombent sous 4,5:1 (Nuit ≈ 3,8 et 4,1 à 0,16 ; Papier 4,32 à
  // 0,12) : tant que le lavis est posé, la fiche les rend en `text.secondary`.
  it.each(themes)('$name : text.secondary ≥ 4,5:1 sur le pic du lavis, pour les 8 teintes', ({ tokens, peak }) => {
    for (const tint of TINTS) {
      const wash = `rgba(${tokens.ambiance[`${tint}Wash`]}, ${peak})`
      expect(contrast(tokens.text.secondary, wash, tokens.surface.base), tint).toBeGreaterThanOrEqual(TEXT)
    }
  })
})

describe('Papier — paires employées par l’interface', () => {
  const textColors = {
    strong: P.text.strong,
    body: P.text.body,
    dialogue: P.text.dialogue,
    secondary: P.text.secondary,
    muted: P.text.muted,
    label: P.text.label,
    row: P.text.row,
    accentText: P.accent.text,
    accentLight: P.accent.light,
    generatedText: P.generated.text,
    generatedSecondary: P.generated.secondary,
    criticalSuccess: P.state.criticalSuccess,
  }
  const surfaces = {
    base: P.surface.base,
    panel: P.surface.panel,
    node: P.surface.node,
    canvas: P.surface.canvas,
    overlay: P.surface.canvasOverlayStrong,
    selected: P.accent.selectedBg,
    paletteSelected: P.palette.selectedBg,
    generated: P.generated.bg,
    pendingBg: P.state.pendingBg,
    rowHover: P.hairline.rowHover,
    subtle: P.hairline.subtle,
    pendingTint: P.state.pendingTint,
    pendingTintStrong: P.state.pendingTintStrong,
    errorTint: P.state.errorTint,
    cycleTint: P.state.cycleTint,
    sunken: P.surface.sunken,
    sunkenStrong: P.surface.sunkenStrong,
  }

  it.each(Object.entries(textColors))('%s ≥ 4,5:1 sur chaque surface', (_name, color) => {
    for (const [surface, background] of Object.entries(surfaces)) {
      expect(contrast(color, background), surface).toBeGreaterThanOrEqual(TEXT)
    }
  })

  // Comme au README : sur le relief et la sélection, validé et à valider tombent sous 4,5:1 ;
  // ils n'y portent jamais seuls un état (libellé mono en texte fort ou corps à côté).
  it('états validé / à valider / erreur ≥ 4,5:1 sur fond et carte', () => {
    for (const color of [P.state.ok, P.state.pending, P.state.error]) {
      for (const background of [P.surface.base, P.surface.panel]) {
        expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(TEXT)
      }
    }
  })

  it('anciennes surfaces (`theme.ts`) : chaque texte sur chaque fond', () => {
    const texts = [
      P.ui.textDefault,
      P.ui.textPrimary,
      P.ui.textSecondary,
      P.ui.textTertiary,
      P.ui.link,
      P.ui.linkHover,
      P.ui.buttonDefaultColor,
      P.ui.inputColor,
    ]
    const backgrounds = [
      P.ui.backgroundPrimary,
      P.ui.backgroundSecondary,
      P.ui.backgroundTertiary,
      P.ui.backgroundPanel,
      P.ui.backgroundPanelHeader,
      P.ui.backgroundElevated,
      P.ui.inputBackground,
      P.ui.stateHoverBackground,
    ]
    for (const color of texts) {
      for (const background of backgrounds) {
        expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(TEXT)
      }
    }
  })

  it('couleurs d’état sur leur fond d’état', () => {
    const pairs: [string, string][] = [
      [P.ui.stateErrorColor, P.ui.stateErrorBackground],
      [P.ui.stateSuccessColor, P.ui.stateSuccessBackground],
      [P.ui.stateInfoColor, P.ui.stateInfoBackground],
      [P.ui.stateWarningColor, P.ui.stateWarningBackground],
      [P.ui.stateLoreColor, P.ui.stateLoreBackground],
      [P.ui.stateSelectedColor, P.ui.stateSelectedBackground],
      [P.ui.buttonSelectedColor, P.ui.buttonSelectedBackground],
      [P.ui.textInverse, P.ui.buttonPrimaryBackground],
      [P.ui.textOnWarning, P.ui.stateWarningColor],
      [P.ui.buttonPrimaryColor, P.ui.stateErrorColor],
      [P.ui.buttonPrimaryColor, P.ui.stateErrorBorder],
    ]
    for (const [color, background] of pairs) {
      expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(TEXT)
    }
  })

  it('traits porteurs de sens ≥ 3:1 : arêtes, bordures d’état, focus des champs', () => {
    const strokes = [
      P.graphEdge.neutral,
      P.ui.borderFocus,
      P.ui.inputBorder,
      P.ui.inputFocusBorder,
      P.ui.stateErrorBorder,
      P.ui.stateWarningBorder,
      P.ui.statePendingBorder,
      P.ui.stateAcceptedBorder,
      P.ui.buttonSelectedBorder,
      P.state.pendingLine,
      P.ambiance.dashed,
    ]
    for (const stroke of strokes) {
      expect(contrast(stroke, P.surface.base), stroke).toBeGreaterThanOrEqual(STROKE)
      expect(contrast(stroke, P.surface.canvas), stroke).toBeGreaterThanOrEqual(STROKE)
    }
  })

  it('couverture vide de l’accueil (20.20 lot C) : anneau pointillé ≥ 3:1, libellé ≥ 4,5:1', () => {
    expect(contrast(P.ambiance.dashed, P.ambiance.emptyCover)).toBeGreaterThanOrEqual(STROKE)
    // Libellé de la couverture (`text.secondary`) et texte secondaire historique.
    for (const color of [P.text.secondary, P.ui.textSecondary]) {
      expect(contrast(color, P.ambiance.emptyCover), color).toBeGreaterThanOrEqual(TEXT)
    }
  })

  it('comparaison de deux répliques (12.2) : mot marqué ≥ 4,5:1, trait ≥ 3:1, dans les deux thèmes', () => {
    for (const tokens of [nightTokens, paperTokens]) {
      const panel = tokens.surface.panel
      expect(contrast(tokens.text.strong, tokens.palette.highlight, panel)).toBeGreaterThanOrEqual(TEXT)
      expect(contrast(tokens.accent.text, tokens.palette.highlight, panel)).toBeGreaterThanOrEqual(STROKE)
      expect(contrast(tokens.accent.text, panel, panel)).toBeGreaterThanOrEqual(TEXT)
    }
  })

  it('rangées du panneau de validation : textes historiques ≥ 4,5:1, survol compris', () => {
    for (const background of [P.hairline.tint, P.hairline.tintStrong, P.hairline.tintHover, P.hairline.badge]) {
      for (const color of [P.ui.textPrimary, P.ui.textSecondary, P.ui.textTertiary]) {
        expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(TEXT)
      }
    }
    expect(contrast(P.ui.stateErrorColor, P.hairline.tintStrong)).toBeGreaterThanOrEqual(TEXT)
    for (const color of [P.ui.stateWarningColor, P.ui.stateLoreColor]) {
      expect(contrast(color, P.hairline.badge), color).toBeGreaterThanOrEqual(TEXT)
    }
  })

  it('issues de test : libellés ≥ 4,5:1 sur la carte, liens et ports ≥ 3:1 partout', () => {
    for (const color of Object.values(P.outcome)) {
      for (const background of [P.surface.base, P.surface.panel, P.surface.node]) {
        expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(TEXT)
      }
      for (const background of [P.surface.canvas, P.surface.nodeHeader]) {
        expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(STROKE)
      }
    }
  })

  it('pastilles de locuteur et anneau d’effets du graphe historique ≥ 3:1', () => {
    for (const color of Object.values(P.category)) {
      for (const background of [P.surface.node, P.surface.nodeHeader]) {
        expect(contrast(color, background), `${color} / ${background}`).toBeGreaterThanOrEqual(STROKE)
      }
    }
  })

  it('ports de carte et anneau de sélection ≥ 3:1 sur le canvas', () => {
    for (const stroke of [P.graphEdge.port, P.graphEdge.portOpen, P.nodeBorder.selectedRing]) {
      expect(contrast(stroke, P.surface.canvas), stroke).toBeGreaterThanOrEqual(STROKE)
      expect(contrast(stroke, P.surface.node), stroke).toBeGreaterThanOrEqual(STROKE)
    }
  })
})

describe('Papier — clés et variables', () => {
  it('chaque famille à thème a exactement les clés de Nuit', () => {
    for (const family of THEMED_FAMILIES) {
      const night = nightTokens[family]
      const paper = paperTokens[family]
      if (typeof night === 'object') {
        expect(Object.keys(paper as object).sort(), family).toEqual(Object.keys(night).sort())
      } else {
        expect(typeof paper, family).toBe('string')
      }
    }
  })

  it('Nuit garde ses valeurs : `color-scheme` sombre, défaut inchangé', () => {
    expect(nightTokens.ui.colorScheme).toBe('dark')
    expect(paperTokens.ui.colorScheme).toBe('light')
  })

  it('aucune var(--dg-…) du code sans sa variable', () => {
    const published = new Set<string>()
    for (const [family, entry] of Object.entries(nightTokens)) {
      if (typeof entry === 'object') for (const key of Object.keys(entry)) published.add(tokenVarName(family, key))
      else published.add(tokenVarName(family))
    }
    for (const name of DENSITY_RULES.match(/--dg-[a-z0-9-]+/g) ?? []) published.add(name)
    // Posées sur `<html>` par l'apparence (`applyAppearanceAttributes`).
    for (const name of ['--dg-reading-size', '--dg-reading-direction-size', '--dg-reading-measure']) published.add(name)

    const root = join(__dirname, '..')
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (name === 'node_modules' || name === 'test' || name === '__mocks__') continue
        const path = join(dir, name)
        if (statSync(path).isDirectory()) walk(path)
        else if (/\.(tsx?|css)$/.test(name) && !/\.test\.tsx?$/.test(name)) files.push(path)
      }
    }
    walk(root)
    expect(files.length).toBeGreaterThan(100)

    const unknown: string[] = []
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      for (const match of text.matchAll(/var\((--dg-[a-z0-9-]+)/g)) {
        if (!published.has(match[1])) unknown.push(`${file.slice(root.length)} : ${match[1]}`)
      }
    }
    expect(unknown).toEqual([])
  })
})
