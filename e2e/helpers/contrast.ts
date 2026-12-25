/**
 * Contraste réellement affiché : chaque texte visible contre la pile de fonds et d'opacités composée
 * sous lui, chaque bord de champ et de bouton contre le fond autour. Les contrôles inactifs sont exclus
 * (WCAG 1.4.3), les images de fond aussi : elles se jugent à l'œil.
 */
import type { Page } from '@playwright/test'

export interface ContrastFinding {
  kind: 'texte' | 'invite' | 'champ' | 'bouton'
  ratio: number
  color: string
  background: string
  at: string
  sample: string
}

export interface ContrastThresholds {
  text: number
  field: number
  /** Texte d'invite des champs vides ; absent : non jugé. */
  placeholder?: number
  /** Absent : les bords de bouton ne sont pas jugés (contraste normal). */
  button?: number
}

export async function contrastFindings(
  page: Page,
  thresholds: ContrastThresholds,
): Promise<{ measured: number; below: ContrastFinding[] }> {
  return page.evaluate((limits) => {
    type Rgba = [number, number, number, number]
    type Rgb = [number, number, number]
    const parse = (value: string): Rgba => {
      const srgb = value.match(/color\(srgb ([^)]+)\)/)
      if (srgb) {
        const [r, g, b, a = 1] = srgb[1].split(/[\s/]+/).map(Number)
        return [r * 255, g * 255, b * 255, a]
      }
      const rgb = value.match(/rgba?\(([^)]+)\)/)
      if (!rgb) return [0, 0, 0, 0]
      const [r, g, b, a = 1] = rgb[1].split(/[,\s/]+/).filter(Boolean).map(Number)
      return [r, g, b, a]
    }
    const mix = (top: Rgba, under: Rgb, alpha: number) =>
      [0, 1, 2].map((i) => top[i] * alpha + under[i] * (1 - alpha)) as Rgb
    const luminance = (color: Rgb) => {
      const [r, g, b] = color.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: Rgb, b: Rgb) => {
      const [x, y] = [luminance(a), luminance(b)]
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
    }
    const opacityOf = (el: Element | null) => {
      let opacity = 1
      for (let node = el; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity)
      return opacity
    }
    /** Fond composé de la racine vers l'élément, éléments positionnés dessous compris. */
    const backgroundUnder = (el: Element, x: number, y: number) => {
      const chain: Element[] = []
      for (let node: Element | null = el; node; node = node.parentElement) chain.push(node)
      const stack = document.elementsFromPoint(x, y)
      const from = stack.findIndex((e) => e === el || el.contains(e) || e.contains(el))
      for (const under of from < 0 ? [] : stack.slice(from)) {
        if (chain.includes(under) || el.contains(under)) continue
        chain.splice(Math.max(1, chain.findIndex((p) => p.contains(under))), 0, under)
      }
      let background: Rgb = [255, 255, 255]
      let image = false
      for (const node of chain.reverse()) {
        const style = getComputedStyle(node)
        const color = parse(style.backgroundColor)
        if (color[3]) background = mix(color, background, color[3] * opacityOf(node))
        if (style.backgroundImage.includes('url(')) image = true
      }
      return { background, image }
    }
    const hex = (color: number[]) =>
      `#${color.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
    const inactive = (el: Element) => el.closest('[disabled], [aria-disabled="true"], fieldset:disabled') !== null
    const place = (el: Element) => (el.closest('[data-testid]') as HTMLElement | null)?.dataset.testid ?? el.tagName

    const below = new Map<string, ContrastFinding>()
    let measured = 0
    const judge = (kind: ContrastFinding['kind'], el: Element, color: Rgba, background: Rgb, limit: number, sample: string) => {
      measured += 1
      const value = ratio(mix(color, background, color[3] * opacityOf(el)), background)
      if (value >= limit - 0.005) return
      const finding = { kind, ratio: Number(value.toFixed(2)), color: hex(color), background: hex(background), at: place(el), sample }
      below.set([kind, finding.color, finding.background, finding.at].join('|'), finding)
    }

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const text = walker.currentNode as Text
      const el = text.parentElement
      if (!el || !text.data.trim() || ['STYLE', 'SCRIPT', 'OPTION'].includes(el.tagName) || inactive(el)) continue
      const range = document.createRange()
      range.selectNodeContents(text)
      const box = [...range.getClientRects()].find((r) => r.width > 1 && r.height > 1)
      if (!box) continue
      const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue
      const style = getComputedStyle(el)
      if (style.visibility !== 'visible' || opacityOf(el) < 0.05) continue
      const top = document.elementFromPoint(x, y)
      if (top && top !== el && !el.contains(top) && !top.contains(el)) continue
      const { background, image } = backgroundUnder(el, x, y)
      if (!image) judge('texte', el, parse(style.color), background, limits.text, text.data.trim().slice(0, 40))
    }

    const fields = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), textarea, select'
    for (const el of document.querySelectorAll<HTMLInputElement>('input[placeholder], textarea[placeholder]')) {
      const box = el.getBoundingClientRect()
      if (!limits.placeholder || el.value || inactive(el) || box.width < 2 || box.top < 0 || box.top > innerHeight) continue
      const { background } = backgroundUnder(el, box.left + box.width / 2, box.top + box.height / 2)
      judge('invite', el, parse(getComputedStyle(el, '::placeholder').color), background, limits.placeholder, el.placeholder)
    }
    for (const el of document.querySelectorAll(limits.button ? `${fields}, button` : fields)) {
      const box = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      const border = parse(style.borderTopColor)
      if (box.width < 2 || box.top < 2 || box.top > innerHeight || box.left > innerWidth || inactive(el)) continue
      // Un seul côté tracé est un séparateur de rangée, pas un contour.
      const outlined = (['Top', 'Right', 'Bottom', 'Left'] as const).every(
        (side) => parseFloat(style[`border${side}Width`]) >= 0.5 && style[`border${side}Style`] !== 'none',
      )
      if (!outlined || !border[3] || opacityOf(el) < 0.05) continue
      const [x, y] = [box.left + box.width / 2, box.top + 2]
      const top = document.elementFromPoint(x, y)
      if (top && top !== el && !el.contains(top)) continue
      const { background } = backgroundUnder(el.parentElement ?? el, x, box.top - 2)
      const isButton = el.tagName === 'BUTTON'
      const sample = el.getAttribute('aria-label') ?? el.getAttribute('placeholder') ?? el.textContent?.slice(0, 40) ?? ''
      judge(isButton ? 'bouton' : 'champ', el, border, background, isButton ? (limits.button as number) : limits.field, sample)
    }
    return { measured, below: [...below.values()] }
  }, thresholds)
}
