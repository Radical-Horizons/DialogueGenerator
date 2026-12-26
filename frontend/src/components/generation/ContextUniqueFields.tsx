import { theme } from '../../theme'

/** Champs présents dans une seule fiche, regroupés par fiche. */
export function ContextUniqueFields({
  fieldsByItem,
  selectedFields,
  onToggle,
}: {
  fieldsByItem: Record<string, Record<string, string>>
  selectedFields: readonly string[]
  onToggle: (path: string) => void
}) {
  return (
    <div style={{ marginTop: '2rem', paddingTop: '1rem', borderTop: `1px solid ${theme.border.primary}` }}>
      <div style={{
        marginBottom: '1rem',
        fontSize: '0.9rem',
        fontWeight: 'bold',
        color: theme.text.primary
      }}>
        Champs uniques (par fiche)
      </div>
      <div style={{ fontSize: '0.85rem', color: theme.text.secondary, marginBottom: '1rem' }}>
        Ces champs n'apparaissent que dans une seule fiche. Vous pouvez les mapper sur un champ générique.
      </div>
      {Object.entries(fieldsByItem).map(([itemName, itemFields]) => (
        <div key={itemName} style={{ marginBottom: '1.5rem' }}>
          <div style={{
            fontWeight: 'bold',
            marginBottom: '0.5rem',
            color: theme.text.primary,
            fontSize: '0.9rem'
          }}>
            {itemName}
          </div>
          <div style={{ marginLeft: '1rem' }}>
            {Object.entries(itemFields).map(([path, label]) => {
              const isSelected = selectedFields.includes(path)
              return (
                <div
                  key={path}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0.25rem 0',
                    cursor: 'pointer',
                    color: isSelected ? theme.text.primary : theme.text.secondary,
                  }}
                  onClick={() => onToggle(path)}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggle(path)}
                    style={{ marginRight: '0.5rem' }}
                  />
                  <span style={{ fontSize: '0.85rem' }}>{label}</span>
                  <span style={{
                    marginLeft: '0.5rem',
                    fontSize: '0.75rem',
                    color: theme.text.tertiary
                  }}>
                    ({path})
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
