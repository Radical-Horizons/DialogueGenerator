/**
 * Éditeur en trois champs pour un test d'attribut Unity (Attribut+Compétence:DD).
 *
 * Story 20.19 (R21) : caractéristique et compétence viennent du catalogue. Une saisie inconnue
 * n'est plus ramenée en silence vers une valeur voisine : elle reste telle quelle, la raison
 * s'affiche sous son sous-champ avec la suggestion la plus proche, et c'est à l'hôte de ne pas
 * l'écrire (`catalogTestValue`). Une valeur connue prend son id Unity à la sortie du champ.
 */
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useState,
  type CSSProperties,
} from 'react'
import { theme } from '../../theme'
import { mechanicalFormClass } from '../../theme/fieldTokens'
import { FuzzyPickerInput } from '../shared/FuzzyPickerInput'
import { InlineFieldError, fieldErrorBorder } from '../shared/InlineFieldError'
import { CatalogRefusal } from '../shared/CatalogRefusal'
import { useSkillCheckCatalog } from '../../hooks/useSkillCheckCatalog'
import {
  compactCatalogToken,
  formatAttributeSkillTest,
  localAttributeSkillTestFieldError,
  parseAttributeSkillTest,
  type AttributeSkillTestField,
} from '../../utils/attributeSkillTest'
import { useFieldHelp } from '../help/useFieldHelp'
import { resolveCatalogId, type CatalogResolution } from '../../utils/mechanicsCatalog'

export interface AttributeSkillTestEditorProps {
  value: string | undefined
  onChange: (test: string | undefined) => void
}

const dcInputStyle = (hasError: boolean): CSSProperties => ({
  border: `1px solid ${fieldErrorBorder(hasError, theme.input.border)}`,
  backgroundColor: theme.background.tertiary,
  color: theme.text.primary,
})

const sublabelStyle: CSSProperties = {
  color: theme.text.secondary,
}

export const AttributeSkillTestEditor = memo(function AttributeSkillTestEditor({
  value,
  onChange,
}: AttributeSkillTestEditorProps) {
  const baseId = useId()
  const difficultyHelp = useFieldHelp('difficulty')
  const { attributes: attributeOptions, skills: skillOptions } = useSkillCheckCatalog()
  const parsed = useMemo(() => parseAttributeSkillTest(value), [value])
  const [parts, setParts] = useState(parsed)
  /** Sous-champ quitté (ou ENTRÉE) depuis sa dernière frappe : son refus s'affiche même en début de mot. */
  const [settled, setSettled] = useState<Record<'attribute' | 'skill', boolean>>({ attribute: false, skill: false })

  useEffect(() => {
    setParts(parsed)
  }, [parsed])

  const catalogResolution = useCallback(
    (field: 'attribute' | 'skill'): CatalogResolution | null => {
      const options = field === 'attribute' ? attributeOptions : skillOptions
      const raw = parts[field].trim()
      return options.length > 0 && raw ? resolveCatalogId(raw, options) : null
    },
    [attributeOptions, skillOptions, parts],
  )

  /** Refus (saisie) ou signalement (valeur reçue) d'une partie hors catalogue. */
  const catalogNotice = (field: 'attribute' | 'skill') => {
    const resolution = catalogResolution(field)
    if (!resolution || resolution.known) return null
    const present = parts[field].trim() === parsed[field].trim()
    if (!present && resolution.prefix && !settled[field]) return null
    return { present, suggestion: resolution.suggestion }
  }
  const attributeNotice = catalogNotice('attribute')
  const skillNotice = catalogNotice('skill')

  const fieldErrors = useMemo(
    () => ({
      // Un nom du catalogue écrit en libellé (« Armes de Poing ») prend son id à la sortie : pas d'erreur d'espace.
      attribute: catalogResolution('attribute')?.known
        ? undefined
        : localAttributeSkillTestFieldError('attribute', parts.attribute),
      skill: catalogResolution('skill')?.known ? undefined : localAttributeSkillTestFieldError('skill', parts.skill),
      dc: localAttributeSkillTestFieldError('dc', parts.dc),
    }),
    [parts, catalogResolution],
  )

  const hasFieldError = (field: AttributeSkillTestField): boolean =>
    Boolean(fieldErrors[field]) ||
    (field === 'attribute' && Boolean(attributeNotice)) ||
    (field === 'skill' && Boolean(skillNotice))

  const commitParts = useCallback(
    (next: typeof parts) => {
      setParts(next)
      onChange(formatAttributeSkillTest(next))
    },
    [onChange],
  )

  const updatePart = useCallback(
    (field: AttributeSkillTestField, nextValue: string) => {
      if (field !== 'dc') setSettled((current) => (current[field] ? { ...current, [field]: false } : current))
      commitParts({ ...parts, [field]: nextValue })
    },
    [parts, commitParts],
  )

  const normalizePart = useCallback(
    (field: 'attribute' | 'skill') => {
      const options = field === 'attribute' ? attributeOptions : skillOptions
      const current = parts[field]
      if (!current.trim()) return
      let resolved: string
      if (options.length === 0) {
        resolved = compactCatalogToken(current)
      } else {
        const resolution = resolveCatalogId(current, options)
        if (!resolution.known) {
          // Inconnue : jamais remplacée par une voisine, le refus s'affiche ; elle perd au moins ses espaces.
          setSettled((state) => ({ ...state, [field]: true }))
          resolved = compactCatalogToken(current)
        } else {
          resolved = resolution.value
        }
      }
      if (resolved !== current) commitParts({ ...parts, [field]: resolved })
    },
    [attributeOptions, skillOptions, parts, commitParts],
  )

  return (
    <div className={mechanicalFormClass.testGrid}>
      <label
        htmlFor={`${baseId}-attribute`}
        className={mechanicalFormClass.sublabel}
        style={{ ...sublabelStyle, gridColumn: 1, gridRow: 1 }}
      >
        Caractéristique
      </label>
      <label
        htmlFor={`${baseId}-skill`}
        className={mechanicalFormClass.sublabel}
        style={{ ...sublabelStyle, gridColumn: 2, gridRow: 1 }}
      >
        Compétence
      </label>
      <span
        className={mechanicalFormClass.sublabel}
        style={{ ...sublabelStyle, gridColumn: 3, gridRow: 1, display: 'flex', alignItems: 'center' }}
      >
        <label htmlFor={`${baseId}-dc`}>Difficulté</label>
        {difficultyHelp.button}
      </span>

      <div style={{ gridColumn: 1, gridRow: 2 }} onBlur={() => normalizePart('attribute')}>
        <FuzzyPickerInput
          id={`${baseId}-attribute`}
          value={parts.attribute}
          options={attributeOptions}
          placeholder="Intelligence"
          hasError={hasFieldError('attribute')}
          onChange={(next) => updatePart('attribute', next)}
        />
      </div>
      <div style={{ gridColumn: 2, gridRow: 2 }} onBlur={() => normalizePart('skill')}>
        <FuzzyPickerInput
          id={`${baseId}-skill`}
          value={parts.skill}
          options={skillOptions}
          placeholder="Rhétorique"
          hasError={hasFieldError('skill')}
          onChange={(next) => updatePart('skill', next)}
        />
      </div>
      <input
        id={`${baseId}-dc`}
        className={mechanicalFormClass.input}
        type="text"
        inputMode="numeric"
        value={parts.dc}
        placeholder="8"
        aria-invalid={hasFieldError('dc')}
        onChange={(e) => updatePart('dc', e.target.value.replace(/[^\d]/g, ''))}
        style={{ ...dcInputStyle(hasFieldError('dc')), gridColumn: 3, gridRow: 2 }}
      />

      <div style={{ gridColumn: 1, gridRow: 3, minWidth: 0 }}>
        {attributeNotice ? (
          <CatalogRefusal
            kind="attribute"
            value={parts.attribute}
            suggestion={attributeNotice.suggestion}
            present={attributeNotice.present}
            onAccept={(next) => commitParts({ ...parts, attribute: next })}
          />
        ) : (
          <InlineFieldError message={fieldErrors.attribute} />
        )}
      </div>
      <div style={{ gridColumn: 2, gridRow: 3, minWidth: 0 }}>
        {skillNotice ? (
          <CatalogRefusal
            kind="skill"
            value={parts.skill}
            suggestion={skillNotice.suggestion}
            present={skillNotice.present}
            onAccept={(next) => commitParts({ ...parts, skill: next })}
          />
        ) : (
          <InlineFieldError message={fieldErrors.skill} />
        )}
      </div>
      <div style={{ gridColumn: 3, gridRow: 3 }}>
        <InlineFieldError message={fieldErrors.dc} />
      </div>
      {difficultyHelp.note && <div style={{ gridColumn: '1 / -1', gridRow: 4, minWidth: 0 }}>{difficultyHelp.note}</div>}
    </div>
  )
})
