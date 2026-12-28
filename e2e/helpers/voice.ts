/**
 * Ce qu'un lecteur d'écran lirait sans que le focus bouge : chaque texte qui arrive dans une zone
 * `status`, `alert` ou `aria-live`, dans l'ordre. Une zone sous `inert` ou `aria-hidden` se tait,
 * comme pour un vrai lecteur. Une zone insérée déjà remplie compte aussi : certains la lisent.
 */
import type { Page } from '@playwright/test'

declare global {
  interface Window {
    __spoken?: string[]
  }
}

/** À appeler avant `page.goto`. */
export async function listen(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const LIVE = '[role="status"], [role="alert"], [aria-live="polite"], [aria-live="assertive"]'
    const spoken: string[] = []
    window.__spoken = spoken
    const say = (zone: Element, text: string | null) => {
      const words = (text ?? '').replace(/\s+/g, ' ').trim()
      if (words && !zone.closest('[inert], [aria-hidden="true"]')) spoken.push(words)
    }
    new MutationObserver((records) => {
      const changed = new Map<Element, string | null>()
      const inserted = new Set<Element>()
      for (const record of records) {
        const host = record.target instanceof Element ? record.target : record.target.parentElement
        const zone = host?.closest(LIVE) ?? null
        if (record.type === 'characterData') {
          if (zone) changed.set(zone, zone.textContent)
          continue
        }
        for (const node of record.addedNodes) {
          if (zone) {
            const whole = zone.getAttribute('aria-atomic') !== 'false'
            changed.set(zone, whole ? zone.textContent : `${changed.get(zone) ?? ''} ${node.textContent ?? ''}`)
          } else if (node instanceof Element) {
            if (node.matches(LIVE)) inserted.add(node)
            node.querySelectorAll(LIVE).forEach((one) => inserted.add(one))
          }
        }
      }
      changed.forEach((text, zone) => say(zone, text))
      inserted.forEach((zone) => {
        if (!changed.has(zone) && zone.isConnected) say(zone, zone.textContent)
      })
    }).observe(document, { subtree: true, childList: true, characterData: true })
  })
  return () => page.evaluate(() => window.__spoken ?? [])
}
