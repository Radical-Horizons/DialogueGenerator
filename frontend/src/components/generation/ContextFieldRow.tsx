import { theme } from '../../theme'
import type { FieldInfo } from '../../types/contextFields'
import { isEnabledFlag } from '../../utils/contextFields'
import type { FieldNode } from './contextFieldTree'

function fieldIndicator(fieldInfo: FieldInfo, suggestedFields: readonly string[]) {
  const isSuggested = fieldInfo.suggested || suggestedFields.includes(fieldInfo.path)
  const importance = fieldInfo.importance ||
    (fieldInfo.frequency >= 0.8 ? 'essential' :
     fieldInfo.frequency >= 0.2 ? 'common' : 'rare')
  const isEssential = isEnabledFlag(fieldInfo.is_essential)
  const isInvalid = fieldInfo.is_valid === false
  const isInConfig = fieldInfo.is_in_config === true

  // Afficher un avertissement si le champ est invalide
  if (isInvalid) {
    return { icon: '✕', color: theme.state.error.color, title: 'Champ invalide (n\'existe pas dans les données GDD)' }
  }

  if (isSuggested) {
    return { icon: '✓', color: theme.state.success.color, title: 'Champ suggéré' }
  }

  // ★ doit représenter les champs essentiels (is_essential), pas la fréquence.
  if (isEssential) {
    return { icon: '★', color: theme.state.info.color, title: 'Champ essentiel' }
  }

  // Indicateur pour les champs dans la config mais non essentiels
  if (isInConfig) {
    return { icon: '•', color: theme.text.secondary, title: 'Champ dans la configuration' }
  }

  switch (importance) {
    case 'essential':
    case 'common':
      return { icon: 'ⓘ', color: theme.text.secondary, title: 'Champ commun' }
    case 'rare':
      return { icon: '○', color: theme.text.tertiary, title: 'Champ rare' }
    default:
      return null
  }
}

/** Ce que chaque marque d'un champ veut dire. */
export function ContextFieldLegend() {
  return (
    <div>
      <div style={{ marginBottom: '0.5rem', fontWeight: 600 }}>Indicateurs Visuels</div>
      <ul style={{ margin: 0, paddingLeft: '1.25rem', listStyle: 'none' }}>
        <li style={{ marginBottom: '0.25rem' }}>
          <span style={{ color: theme.state.error.color }}>✕</span> Rouge : Champ invalide (n'existe pas dans les données GDD)
        </li>
        <li style={{ marginBottom: '0.25rem' }}>
          <span style={{ color: theme.state.success.color }}>✓</span> Vert : Champ suggéré/recommandé
        </li>
        <li style={{ marginBottom: '0.25rem' }}>
          <span style={{ color: theme.state.info.color }}>★</span> Bleu : Champ essentiel
        </li>
        <li style={{ marginBottom: '0.25rem' }}>
          <span style={{ color: theme.text.secondary }}>•</span> Gris : Champ dans la configuration
        </li>
        <li style={{ marginBottom: '0.25rem' }}>
          <span style={{ color: theme.text.secondary }}>ⓘ</span> Gris : Champ commun
        </li>
        <li>
          <span style={{ color: theme.text.tertiary }}>○</span> Gris clair : Champ rare
        </li>
      </ul>
    </div>
  )
}

export interface ContextFieldTab {
  /** Contexte : un champ essentiel reste coché ; Métadonnées : il se décoche. */
  lockEssential: boolean
  selectedFields: readonly string[]
  suggestedFields: readonly string[]
  expandedPaths: ReadonlySet<string>
  onExpand: (path: string) => void
  onToggle: (path: string) => void
}

/** Un champ de l'arbre, ou une branche qui se déplie. */
export function ContextFieldRow({
  node,
  depth = 0,
  ...tab
}: ContextFieldTab & { node: FieldNode; depth?: number }) {
  const { lockEssential, selectedFields, suggestedFields, expandedPaths, onExpand, onToggle } = tab
  const isExpanded = expandedPaths.has(node.path)
  const hasChildren = node.children.length > 0
  const isLocked = lockEssential && isEnabledFlag(node.fieldInfo.is_essential)
  const isSelected = isLocked || selectedFields.includes(node.path)
  // Un « dict » peut être une feuille après l'aplatissement : ce sont ses enfants affichés qui comptent.
  const isLeaf = !hasChildren
  const indicator = fieldIndicator(node.fieldInfo, suggestedFields)

  return (
    <div>
      <div
        className="dg-list-row"
        data-selected={isSelected}
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '0.5rem',
          paddingLeft: `${depth * 1.5 + 0.5}rem`,
          cursor: isLeaf ? 'pointer' : 'default',
          borderRadius: '4px',
          marginBottom: '0.25rem',
        }}
        onClick={() => {
          if (hasChildren) {
            onExpand(node.path)
          } else if (isLeaf) {
            onToggle(node.path)
          }
        }}
        title={node.fieldInfo.category ? `Catégorie: ${node.fieldInfo.category}` : undefined}
      >
        {hasChildren && (
          <span
            style={{
              marginRight: '0.5rem',
              color: theme.text.secondary,
              userSelect: 'none',
            }}
          >
            {isExpanded ? '▼' : '▶'}
          </span>
        )}

        {isLeaf && (
          <input
            type="checkbox"
            checked={isSelected}
            disabled={isLocked}
            onChange={(e) => {
              e.stopPropagation()
              if (!isLocked) {
                onToggle(node.path)
              }
            }}
            onClick={(e) => e.stopPropagation()}
            style={{
              marginRight: '0.5rem',
              cursor: isLocked ? 'not-allowed' : 'pointer',
              opacity: isLocked ? 0.6 : 1,
            }}
            title={isLocked ? 'Champ essentiel (toujours sélectionné)' : undefined}
          />
        )}

        {indicator && (
          <span
            style={{
              marginRight: '0.5rem',
              color: indicator.color,
              fontSize: '0.9rem',
            }}
            title={indicator.title}
          >
            {indicator.icon}
          </span>
        )}

        <span
          style={{
            flex: 1,
            color: theme.text.primary,
            fontWeight: isSelected ? 'bold' : 'normal',
          }}
        >
          {node.label}
        </span>

        {isLeaf && (
          <span
            style={{
              fontSize: '0.75rem',
              color: theme.text.tertiary,
              marginLeft: '0.5rem',
            }}
          >
            ({node.fieldInfo.type})
          </span>
        )}
      </div>

      {hasChildren && isExpanded && (
        <div>
          {node.children.map((child) => (
            <ContextFieldRow key={child.path} {...tab} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}
