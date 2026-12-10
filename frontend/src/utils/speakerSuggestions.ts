/**
 * Locuteurs proposés quand on écrit un nom dans la scène (story 18.7) : la distribution de la
 * fiche, PNJ puis PJ. Une valeur hors fiche reste permise.
 */
import { speakerKey } from './sceneDramatis'
import type { SceneSheet } from './sceneSheet'

/** `speakerKey` garde les apostrophes ; ici « grish tvok » doit retrouver « Grish T'vok ». */
const looseKey = (name: string): string => speakerKey(name).replace(/'/g, '')

export function sceneCastNames(sheet: Pick<SceneSheet, 'npcs' | 'pc'>): string[] {
  const names = new Map<string, string>()
  for (const ref of [...sheet.npcs, ...(sheet.pc ? [sheet.pc] : [])]) {
    const key = looseKey(ref.name)
    if (key && !names.has(key)) names.set(key, ref.name)
  }
  return [...names.values()]
}

/** Noms qui contiennent la saisie, dans l'ordre de la fiche. */
export function matchingSpeakers(cast: readonly string[], typed: string): string[] {
  const key = looseKey(typed)
  return cast.filter((name) => looseKey(name).includes(key))
}
