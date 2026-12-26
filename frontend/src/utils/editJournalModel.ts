/**
 * Journal d'édition (story 20.17, A12) — fonctions pures : versions d'une réplique (ajout
 * dédoublonné, résumé au-delà de 20), suivi de l'option affichée, fusion de deux journaux (409),
 * reprise de `regenerationHistory` et libellés de méta du tiroir Versions.
 */
import type {
  EditJournal,
  EditJournalEntry,
  JournalDismissed,
  JournalSummarizedVersion,
  JournalVariants,
  JournalVersion,
  JournalVersionKind,
} from '../types/editJournal'
import type { ReplyOption } from '../store/writeSlot/model'
import { randomUuid } from './randomId'
import { countWords } from './sceneWordCount'

/** Versions gardées entières par réplique ; les plus anciennes ne gardent que `{at, text}`. */
export const MAX_JOURNAL_VERSIONS = 20

/** Identifiant de version unique entre deux onglets (fusion par `id` au 409). */
const newVersionId = () => `v-${randomUuid()}`

/** Version à ajouter : `id` et `at` posés par {@link appendVersion} s'ils manquent. */
export type NewJournalVersion = Omit<JournalVersion, 'id' | 'at'> & Partial<Pick<JournalVersion, 'id' | 'at'>>

const isGeneratedKind = (kind: JournalVersionKind) => kind === 'generee' || kind === 'regeneree'

/** Résume au-delà de {@link MAX_JOURNAL_VERSIONS} : les plus anciennes passent dans `summarized`. */
function capVersions(entry: EditJournalEntry, versions: JournalVersion[]): EditJournalEntry {
  if (versions.length <= MAX_JOURNAL_VERSIONS) return { ...entry, versions }
  const overflow = versions.slice(0, versions.length - MAX_JOURNAL_VERSIONS)
  const summarized: JournalSummarizedVersion[] = [
    ...(entry.summarized ?? []),
    ...overflow.filter((version) => !version.legacy).map(({ at, text }) => ({ at, text })),
  ]
  return { ...entry, versions: versions.slice(-MAX_JOURNAL_VERSIONS), summarized }
}

/**
 * Ajoute une version ; rien si son texte est celui de la dernière (sortie d'un champ sans
 * changement, réécriture suivie de la sortie du champ). Renvoie la même entrée si rien n'a changé.
 */
export function appendVersion(
  entry: EditJournalEntry | undefined,
  version: NewJournalVersion,
  now: Date = new Date(),
  options: { allowRepeat?: boolean } = {},
): EditJournalEntry {
  const base = entry ?? {}
  const versions = base.versions ?? []
  const last = versions[versions.length - 1]
  if (!options.allowRepeat && last && last.text === version.text) return base
  const full: JournalVersion = { ...version, id: version.id ?? newVersionId(), at: version.at ?? now.toISOString() }
  return capVersions(base, [...versions, full])
}

/** L'entrée a-t-elle une version (entière ou résumée) ? */
export function hasVersions(entry: EditJournalEntry | undefined): boolean {
  return Boolean(entry && ((entry.versions?.length ?? 0) > 0 || (entry.summarized?.length ?? 0) > 0))
}

/**
 * Ajoute une version à une réplique dont le texte était `before` : ce texte devient « originale » s'il
 * n'y en a aucune. `restore` : toujours une version, même vers le texte de la dernière.
 */
export function appendVersionAfter(
  entry: EditJournalEntry | undefined,
  version: NewJournalVersion,
  { before, restore }: { before?: string; restore?: boolean } = {},
): EditJournalEntry {
  let base = entry
  if (before?.trim() && before !== version.text) {
    if (!hasVersions(base)) {
      base = appendVersion(base, { by: 'auteur', kind: 'originale', text: before })
    } else if (restore && base?.versions?.length) {
      // Texte courant jamais consigné (undo, frappe hors journal) : gardé avant d'être remplacé.
      base = appendVersion(base, { by: 'auteur', kind: 'retouchee', text: before })
    }
  }
  return appendVersion(base, version, undefined, { allowRepeat: restore })
}

/** Option affichée d'une réplique générée : rang (à partir de 1), nombre, texte et génération. */
export interface ShownOption {
  rank: number
  count: number
  text: string
  model?: string
  instruction?: string
  /** Intention déclarée à la génération de l'option (story 20.23). */
  intention?: string
  /** Genre d'une version ajoutée ; une version suivie garde le sien. */
  kind: 'generee' | 'regeneree'
}

/**
 * Tant que la réplique a des options, la dernière version générée suit l'option affichée (rang,
 * texte) au lieu d'en créer une par clic ‹ › ; si une retouche l'a suivie, l'option affichée
 * devient une version de plus (rien ne se perd).
 */
export function followShownOption(entry: EditJournalEntry | undefined, shown: ShownOption, now: Date = new Date()): EditJournalEntry {
  const base = entry ?? {}
  const versions = base.versions ?? []
  const last = versions[versions.length - 1]
  const fields = {
    optionRank: shown.rank,
    optionCount: shown.count,
    text: shown.text,
    kind: shown.kind,
    ...(shown.model ? { model: shown.model } : {}),
    ...(shown.instruction ? { instruction: shown.instruction } : {}),
    ...(shown.intention ? { intention: shown.intention } : {}),
  }
  if (last && isGeneratedKind(last.kind) && !last.legacy) {
    const next: JournalVersion = { ...last, ...fields, kind: last.kind }
    if (!shown.instruction) delete next.instruction
    if (!shown.intention) delete next.intention
    if (JSON.stringify(next) === JSON.stringify(last)) return base
    return { ...base, versions: [...versions.slice(0, -1), next] }
  }
  return appendVersion(base, { by: 'llm', ...fields }, now)
}

/** Le journal garde-t-il ce texte comme une version que l'auteur a écrite après celui de cette option ? */
export function isRetouchOf(
  entry: EditJournalEntry | undefined,
  { line, received }: Pick<ReplyOption, 'line' | 'received'>,
  text: string,
): boolean {
  const versions = entry?.versions ?? []
  const origin = versions.map((version) => version.text === line || version.text === received?.line).lastIndexOf(true)
  return origin >= 0 && versions.slice(origin + 1).some((version) => version.by === 'auteur' && version.text === text)
}

const dismissedKey = (d: JournalDismissed) => JSON.stringify([d.rule, d.nodeId, d.field, d.choiceId, d.span])

/** Ajoute une note écartée, sans doublon. */
export function appendDismissed(entry: EditJournalEntry | undefined, dismissed: JournalDismissed): EditJournalEntry {
  const base = entry ?? {}
  const list = base.dismissed ?? []
  const key = dismissedKey(dismissed)
  if (list.some((item) => dismissedKey(item) === key)) return base
  return { ...base, dismissed: [...list, dismissed] }
}

const byAt = (a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at)

function unionVersions(local: JournalVersion[] = [], server: JournalVersion[] = []): JournalVersion[] {
  const byId = new Map<string, JournalVersion>()
  for (const version of server) byId.set(version.id, version)
  // Une version suivie (option affichée) a pu changer ici depuis : la copie locale l'emporte.
  for (const version of local) byId.set(version.id, version)
  return [...byId.values()].sort(byAt)
}

function unionSummarized(
  local: JournalSummarizedVersion[] = [],
  server: JournalSummarizedVersion[] = [],
): JournalSummarizedVersion[] {
  const seen = new Set<string>()
  const out: JournalSummarizedVersion[] = []
  for (const item of [...server, ...local]) {
    const key = `${item.at}\u0000${item.text}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push(item)
  }
  return out.sort(byAt)
}

function unionDismissed(local: JournalDismissed[] = [], server: JournalDismissed[] = []): JournalDismissed[] {
  const seen = new Set<string>()
  return [...server, ...local].filter((item) => {
    const key = dismissedKey(item)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function withoutEmpty(entry: EditJournalEntry): EditJournalEntry {
  const next: EditJournalEntry = { ...entry }
  if (!next.versions?.length) delete next.versions
  if (!next.summarized?.length) delete next.summarized
  if (!next.dismissed?.length) delete next.dismissed
  if (!next.variants) delete next.variants
  if (!next.provenance) delete next.provenance
  return next
}

/** Options d'une réplique au plus : la comparaison côte à côte n'a de place que pour quatre colonnes. */
export const MAX_REPLY_OPTIONS = 4

/** Option qui n'a plus de place dans sa réplique : l'appelant la garde aux textes sans place. */
export interface DisplacedOption {
  nodeId: string
  speaker: string
  option: ReplyOption
}

/** Le même texte sur les deux appareils : même appel, sinon même réplique. */
function isSameOption(a: ReplyOption, b: ReplyOption): boolean {
  if (a.callId !== null && b.callId !== null) return a.callId === b.callId
  // Texte pris à l'autre appareil pendant qu'il l'écrivait : le même, un peu plus loin dans la frappe.
  return a.line === b.line || Boolean(a.elsewhere && b.elsewhere)
}

const isSameCall = (a: ReplyOption, b: ReplyOption) => a.callId !== null && a.callId === b.callId

/** Notre option et celle du journal quand c'est la même, l'une des deux sinon. */
interface OptionPair {
  mine?: ReplyOption
  theirs?: ReplyOption
}

/** Chaque option, dans notre ordre puis celui du journal ; une jumelle ne sert qu'une fois, l'appel d'abord. */
function pairOptions(mine: readonly ReplyOption[], theirs: readonly ReplyOption[]): OptionPair[] {
  const pairs: OptionPair[] = mine.map((option) => ({ mine: option }))
  let free = [...theirs]
  for (const isSame of [isSameCall, isSameOption]) {
    for (const pair of pairs) {
      const own = pair.mine
      if (!own || pair.theirs) continue
      pair.theirs = free.find((option) => isSame(own, option))
      free = free.filter((option) => option !== pair.theirs)
    }
  }
  return [...pairs, ...free.map((option) => ({ theirs: option }))]
}

/** La même option des deux côtés : celle qui cite son appel, puis celle que l'auteur a retouchée, sinon la nôtre. */
function richerOption({ mine, theirs }: OptionPair): ReplyOption {
  if (!mine || !theirs) return (mine ?? theirs) as ReplyOption
  const isRetouched = ({ line, received }: ReplyOption) => received !== null && line !== received.line
  const isTheirs =
    (mine.callId === null) !== (theirs.callId === null)
      ? mine.callId === null
      : isRetouched(theirs) && !isRetouched(mine)
  const [kept, other] = isTheirs ? [theirs, mine] : [mine, theirs]
  // Lue en invité, une option n'a pas son coût : l'autre côté le rend.
  return { ...kept, costUsd: kept.costUsd ?? other.costUsd }
}

/** Texte pris à la scène de l'autre appareil avant que son journal n'arrive avec l'option qui le porte. */
const isBorrowed = ({ callId, received, seed }: ReplyOption) => callId === null && received === null && !seed

/**
 * Options d'une même réplique tenues ici et au journal, réunies : notre ordre et notre option
 * affichée. Une réplique rouverte avant la lecture de son journal ne montre que son texte (`seed`) :
 * il ne compte pas, l'ordre et l'option affichée sont ceux du journal. `known` : options de notre
 * dernier état commun avec le journal, où celle qui nous manque a été retirée ici, pas ajoutée là-bas.
 */
export function uniteVariants(
  mine: JournalVariants,
  theirs: JournalVariants,
  known: readonly ReplyOption[] = [],
): { variants: JournalVariants; displaced: ReplyOption[]; isShownTheirs: boolean } {
  const current = mine.options[mine.shown]
  const isProvisional = Boolean(current.seed) && !theirs.options.some(({ seed, line }) => seed && line === current.line)
  let pairs: OptionPair[]
  if (isProvisional) {
    const own = mine.options.filter((option) => option !== current)
    pairs = pairOptions(theirs.options, own).map(({ mine: read, theirs: held }) => ({ mine: held, theirs: read }))
  } else {
    // Retouchée là-bas depuis : le texte est neuf, le retrait d'ici ne le concernait pas.
    const isRemovedHere = (option: ReplyOption) =>
      known.some((before) => isSameOption(before, option) && before.line === option.line)
    pairs = pairOptions(mine.options, theirs.options).filter((pair) => pair.mine || !isRemovedHere(pair.theirs as ReplyOption))
  }
  const all = pairs.map(richerOption)
  const original = (option: ReplyOption) =>
    (isBorrowed(option) && all.find((other) => !isBorrowed(other) && other.line === option.line)) || option
  const wanted = isProvisional ? theirs.options[theirs.shown] : current
  const shown = original(all[pairs.findIndex((pair) => (isProvisional ? pair.theirs : pair.mine) === wanted)])
  const distinct = all.filter((option) => original(option) === option)
  const fitting = distinct.slice(0, MAX_REPLY_OPTIONS)
  // Celle qui est dans la réplique reste toujours une option.
  const options = fitting.includes(shown) ? fitting : [...fitting.slice(0, -1), shown]
  return {
    variants: { source: theirs.source, options, shown: options.indexOf(shown) },
    displaced: distinct.filter((option) => !options.includes(option)),
    isShownTheirs: isProvisional,
  }
}

/**
 * Fusion au 409, ou d'un journal quitté : versions et notes écartées par union (versions par `id`,
 * triées par heure, plafonnées). Options et provenance : celles du serveur pour une réplique que rien
 * n'a touchée ici (`localState`) ; pour les autres, les options des deux côtés se réunissent, sauf
 * celles retirées ici depuis `known`, dernier état lu ou écrit au serveur ; une réplique gardée ou
 * retirée ici n'en a plus.
 */
export function mergeEditJournals(
  local: EditJournal,
  server: EditJournal,
  localState: ReadonlySet<string> = new Set(),
  known: EditJournal['entries'] = {},
): { journal: EditJournal; displaced: DisplacedOption[] } {
  const entries: Record<string, EditJournalEntry> = {}
  const displaced: DisplacedOption[] = []
  const ids = new Set([...Object.keys(server.entries ?? {}), ...Object.keys(local.entries ?? {})])
  for (const nodeId of ids) {
    const mine = local.entries?.[nodeId] ?? {}
    const theirs = server.entries?.[nodeId] ?? {}
    let { variants, provenance } = localState.has(nodeId) ? mine : theirs
    if (localState.has(nodeId) && mine.variants && theirs.variants) {
      const united = uniteVariants(mine.variants, theirs.variants, known[nodeId]?.variants?.options)
      variants = united.variants
      if (mine.variants.options[mine.variants.shown]?.seed) provenance ??= theirs.provenance
      for (const option of united.displaced) {
        displaced.push({ nodeId, speaker: united.variants.source.speaker, option })
      }
    }
    const merged = capVersions(
      { summarized: unionSummarized(mine.summarized, theirs.summarized) },
      unionVersions(mine.versions, theirs.versions),
    )
    const entry = withoutEmpty({
      ...merged,
      variants,
      provenance,
      dismissed: unionDismissed(mine.dismissed, theirs.dismissed),
    })
    if (Object.keys(entry).length > 0) entries[nodeId] = entry
  }
  return { journal: { entries }, displaced }
}

/** Options lisibles d'une entrée, l'une d'elles affichée ; rien si elle n'en a pas. */
function readVariants(variants: EditJournalEntry['variants']): Pick<EditJournalEntry, 'variants'> {
  if (!Array.isArray(variants?.options) || variants.options.length === 0) return {}
  const shown = Math.min(Math.max(0, Number(variants.shown) || 0), variants.options.length - 1)
  return { variants: { ...variants, shown } }
}

/** Lecture tolérante d'un journal venu du serveur : une entrée mal formée est ignorée. */
export function readEditJournal(raw: unknown): EditJournal {
  const entries = (raw as { entries?: unknown } | null)?.entries
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return { entries: {} }
  const out: Record<string, EditJournalEntry> = {}
  for (const [nodeId, value] of Object.entries(entries as Record<string, unknown>)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const { variants, ...entry } = value as EditJournalEntry
    out[nodeId] = {
      ...entry,
      ...readVariants(variants),
      ...(Array.isArray(entry.versions)
        ? { versions: entry.versions.filter((v) => v && typeof v.text === 'string' && typeof v.id === 'string') }
        : {}),
    }
  }
  return { entries: out }
}

interface RegenerationEntryLike {
  timestamp?: unknown
  instructions?: unknown
  generationId?: unknown
}

/**
 * `regenerationHistory` d'un nœud (anciennes régénérations, sans texte) en versions « Régénérée »
 * marquées `legacy` : heure et consigne, ni diff ni restauration. Jamais réécrites dans le nœud.
 */
export function legacyVersions(history: unknown): JournalVersion[] {
  if (!Array.isArray(history)) return []
  return history
    .filter((item): item is RegenerationEntryLike => Boolean(item) && typeof item === 'object')
    .filter((item) => typeof item.timestamp === 'string')
    .map((item, index) => ({
      id: `legacy-${typeof item.generationId === 'string' ? item.generationId : index}`,
      at: item.timestamp as string,
      by: 'llm' as const,
      kind: 'regeneree' as const,
      ...(typeof item.instructions === 'string' && item.instructions.trim() ? { instruction: item.instructions.trim() } : {}),
      text: '',
      legacy: true as const,
    }))
}

/** Une ligne du tiroir Versions : version entière, ancienne (legacy) ou résumée. */
export interface VersionRow {
  id: string
  at: string
  kind: JournalVersionKind
  text: string
  version: JournalVersion | null
  /** Ancienne régénération : texte non conservé, ni diff ni restauration. */
  legacy: boolean
  /** Résumée (au-delà des 20 dernières). */
  summarized: boolean
}

/** Lignes du tiroir, de la plus ancienne à la plus récente : résumées, puis versions du journal et anciennes régénérations. */
export function versionRows(entry: EditJournalEntry | undefined, history: unknown): { summarized: VersionRow[]; rows: VersionRow[] } {
  const summarized = (entry?.summarized ?? []).map((item, index) => ({
    id: `summarized-${index}-${item.at}`,
    at: item.at,
    kind: 'retouchee' as const,
    text: item.text,
    version: null,
    legacy: false,
    summarized: true,
  }))
  // Ordre du journal (ordre d'écriture) ; les anciennes régénérations s'y glissent à leur heure.
  const ordered = [...(entry?.versions ?? [])]
  for (const legacy of legacyVersions(history)) {
    const index = ordered.findIndex((version) => !version.legacy && version.at > legacy.at)
    ordered.splice(index < 0 ? ordered.length : index, 0, legacy)
  }
  const rows = ordered.map((version) => ({
      id: version.id,
      at: version.at,
      kind: version.kind,
      text: version.text,
      version,
      legacy: Boolean(version.legacy),
      summarized: false,
    }))
  return { summarized, rows }
}

/** Heure locale « HH:MM » d'une version. */
export function versionTime(at: string): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return '--:--'
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export const VERSION_KIND_LABELS: Record<JournalVersionKind, string> = {
  generee: 'Générée',
  retouchee: 'Retouchée',
  regeneree: 'Régénérée',
  restauree: 'Restaurée',
  originale: 'Texte d’origine',
}

/** Partie « comment » de la méta (sans les mots) : modèle et option, À LA MAIN, DEPUIS HH:MM… */
export function versionOrigin(version: JournalVersion, modelLabel: (model: string | undefined) => string): string {
  if (version.legacy) return 'TEXTE NON CONSERVÉ'
  switch (version.kind) {
    case 'generee':
    case 'regeneree': {
      const parts = [modelLabel(version.model)]
      if (version.optionRank && version.optionCount) parts.push(`OPTION ${version.optionRank} SUR ${version.optionCount}`)
      return parts.join(' · ')
    }
    case 'retouchee':
      return version.rewrite ? 'RÉÉCRITE' : 'À LA MAIN'
    case 'restauree':
      return version.restoredFrom ? `DEPUIS ${versionTime(version.restoredFrom)}` : 'RESTAURÉE'
    case 'originale':
      return 'AVANT LE JOURNAL'
  }
}

/** Méta complète d'une ligne : « GPT-6.2 SOL · OPTION 1 SUR 4 · 212 MOTS ». */
export function versionMeta(version: JournalVersion, modelLabel: (model: string | undefined) => string): string {
  const origin = versionOrigin(version, modelLabel)
  return version.legacy ? origin : `${origin} · ${countWords(version.text)} MOTS`
}

/** Consigne citée (« consigne « plus sec » »), seulement si l'auteur en a écrit une. */
export function versionInstruction(version: JournalVersion): string | null {
  const text = version.instruction?.trim()
  return text ? text : null
}
