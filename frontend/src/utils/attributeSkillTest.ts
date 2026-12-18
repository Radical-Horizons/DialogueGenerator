/**
 * Parse et compose le format Unity ``Attribut+Compétence:DD``.
 */
import type { SkillCheckCatalogEntry } from '../types/skillCheckCatalog'
import { resolveCatalogId } from './mechanicsCatalog'

export interface AttributeSkillTestParts {
  attribute: string
  skill: string
  dc: string
}

const FORBIDDEN_IN_NAME = /[\s:+]/u

/** Découpe une chaîne test Unity en trois parties éditables. */
export function parseAttributeSkillTest(value: string | undefined): AttributeSkillTestParts {
  if (!value?.trim()) {
    return { attribute: '', skill: '', dc: '' }
  }
  const trimmed = value.trim()
  const colonIdx = trimmed.lastIndexOf(':')
  if (colonIdx < 0) {
    const plusIdx = trimmed.indexOf('+')
    if (plusIdx < 0) {
      return { attribute: trimmed, skill: '', dc: '' }
    }
    return {
      attribute: trimmed.slice(0, plusIdx).trim(),
      skill: trimmed.slice(plusIdx + 1).trim(),
      dc: '',
    }
  }
  const dc = trimmed.slice(colonIdx + 1).trim()
  const head = trimmed.slice(0, colonIdx)
  const plusIdx = head.indexOf('+')
  if (plusIdx < 0) {
    return { attribute: head.trim(), skill: '', dc }
  }
  return {
    attribute: head.slice(0, plusIdx).trim(),
    skill: head.slice(plusIdx + 1).trim(),
    dc,
  }
}

/** Compose le format Unity ; chaîne vide si les trois champs sont vides. */
export function formatAttributeSkillTest(parts: AttributeSkillTestParts): string | undefined {
  const attribute = parts.attribute.trim()
  const skill = parts.skill.trim()
  const dc = parts.dc.trim()
  if (!attribute && !skill && !dc) {
    return undefined
  }
  return `${attribute}+${skill}:${dc}`
}

export type AttributeSkillTestField = 'attribute' | 'skill' | 'dc'

/** Messages concis par sous-champ (validation locale). */
export function localAttributeSkillTestFieldError(
  field: AttributeSkillTestField,
  value: string,
): string | undefined {
  const trimmed = value.trim()
  if (!trimmed) {
    return undefined
  }
  if (field === 'dc') {
    if (!/^\d+$/u.test(trimmed)) {
      return 'Le DD doit être un nombre entier.'
    }
    return undefined
  }
  if (FORBIDDEN_IN_NAME.test(trimmed)) {
    return field === 'attribute'
      ? 'Pas d\'espace ni de « + » ou « : ».'
      : 'Pas d\'espace — nom GDD sans espace.'
  }
  return undefined
}

/** Indique si les trois champs forment un test valide côté format Unity. */
export function isCompleteAttributeSkillTest(parts: AttributeSkillTestParts): boolean {
  const attribute = parts.attribute.trim()
  const skill = parts.skill.trim()
  const dc = parts.dc.trim()
  if (!attribute || !skill || !dc) {
    return false
  }
  if (FORBIDDEN_IN_NAME.test(attribute) || FORBIDDEN_IN_NAME.test(skill)) {
    return false
  }
  return /^\d+$/u.test(dc)
}

/** Catalogue d'un test : caractéristiques et compétences (id Unity + libellé). */
export interface AttributeSkillCatalog {
  attributes: SkillCheckCatalogEntry[]
  skills: SkillCheckCatalogEntry[]
}

/** Saisie libre (catalogue injoignable) : le nom perd ses espaces, comme l'id Unity. */
export function compactCatalogToken(raw: string): string {
  return raw.trim().replace(/\s+/g, '')
}

/**
 * Ce qu'un test saisi écrirait (story 20.19) : complet **et** au catalogue, sous ses ids Unity
 * (« intelligence+Armes de Poing:8 » ⇒ `Intelligence+ArmesdePoing:8`) ; sinon `null`, rien ne
 * s'écrit. `catalog` nul : saisie libre, seul le format compte. Une liste vide du catalogue compte
 * comme injoignable pour sa partie. `stored` : test déjà au document.
 */
export function catalogTestValue(
  value: string | undefined,
  catalog: AttributeSkillCatalog | null,
  stored?: string,
): string | null {
  const parts = parseAttributeSkillTest(value)
  if (!parts.attribute.trim() || !parts.skill.trim() || !/^\d+$/u.test(parts.dc.trim())) return null
  // Une partie restée celle du test déjà au document passe telle quelle, même hors catalogue :
  // une valeur présente n'est jamais bloquante (changer le DD de `Raison+Rhetorik:8` s'écrit).
  const storedParts = stored ? parseAttributeSkillTest(stored) : null
  const keep = (field: 'attribute' | 'skill') =>
    storedParts !== null && storedParts[field].trim() !== '' && parts[field].trim() === storedParts[field].trim()
  const attribute =
    catalog && catalog.attributes.length > 0 && !keep('attribute') ? resolveCatalogId(parts.attribute, catalog.attributes) : null
  const skill = catalog && catalog.skills.length > 0 && !keep('skill') ? resolveCatalogId(parts.skill, catalog.skills) : null
  if ((attribute && !attribute.known) || (skill && !skill.known)) return null
  const resolved = {
    attribute: attribute?.known ? attribute.value : parts.attribute.trim(),
    skill: skill?.known ? skill.value : parts.skill.trim(),
    dc: parts.dc.trim(),
  }
  return isCompleteAttributeSkillTest(resolved) ? `${resolved.attribute}+${resolved.skill}:${resolved.dc}` : null
}
