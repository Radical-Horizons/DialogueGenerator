/**
 * Aide sur le choix des bases à synchroniser.
 */
import type { CSSProperties } from 'react'
import { theme } from '../../theme'
import { useFieldHelp } from '../help/useFieldHelp'

/** Explication du filtre de bases. */
function DatabasePerimeterHelpText() {
  const em: CSSProperties = { color: theme.text.primary }
  return (
    <span style={{ display: 'block', fontSize: '0.82rem', lineHeight: 1.45 }}>
      Aucune case cochée, ou toutes : toutes les bases et toutes les pages isolées. Quelques cases :{' '}
      <strong style={em}>seulement</strong> ces bases, sans les pages isolées.
      <br />
      <strong style={em}>Cocher les bases essentielles</strong> : toutes sauf les « secondaires ». Choix enregistré
      aussitôt.
      <br />
      <strong style={em}>Synchronisation complète</strong> : retire du GDD local les bases absentes du choix enregistré
      (pages isolées gardées).
      <br />
      <strong style={em}>Synchroniser cette base</strong> : synchronisation complète de cette base, sans toucher aux
      autres.
      <br />
      Les cases cochées servent aussi sans être enregistrées. Pour garder le choix :{' '}
      <strong style={em}>Enregistrer les bases cochées</strong>.
    </span>
  )
}

export function DatabasePerimeterHelp() {
  const { button, note } = useFieldHelp({
    name: 'bases à synchroniser',
    content: <DatabasePerimeterHelpText />,
  })
  return (
    <>
      {button}
      {note && <div style={{ flexBasis: '100%' }}>{note}</div>}
    </>
  )
}
