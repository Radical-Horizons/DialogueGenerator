/**
 * Aide sur le périmètre des bases à synchroniser.
 */
import type { CSSProperties } from 'react'
import { theme } from '../../theme'
import { useFieldHelp } from '../help/useFieldHelp'

/** Explication du filtre de bases. */
function DatabasePerimeterHelpText() {
  const em: CSSProperties = { color: theme.text.primary }
  return (
    <span style={{ display: 'block', fontSize: '0.82rem', lineHeight: 1.45 }}>
      Cochez les bases Notion à inclure. <strong style={em}>Aucune case</strong> ou{' '}
      <strong style={em}>toutes les cases</strong> cochées = pas de filtre (toutes les bases + toutes
      les fiches page). Si vous restreignez les bases, chaque sync ne traite{' '}
      <strong style={em}>que</strong> ces bases — les fiches (sources page) sont alors ignorées sur ce
      run (évite de parcourir tout le hub). Retirez le filtre pour tout resynchroniser.
      <br />
      <strong style={em}>Cocher essentiels</strong> : coche toutes les bases sauf celles marquées
      « secondaire » et <strong style={em}>enregistre</strong> immédiatement le périmètre sur le
      serveur.
      <br />
      <strong style={em}>Sync complète (bouton global) avec filtre :</strong> les fichiers (ou
      dossiers shards) des bases <em>non</em> cochées sont <strong>retirés</strong> du dossier GDD
      local après promotion du miroir (les fiches page déjà sur disque ne sont pas effacées). Utilisez
      le bouton <strong>Sync cette base</strong> sur une ligne pour une sync complète{' '}
      <em>uniquement</em> sur cette base sans toucher aux autres.
      <br />
      <strong style={em}>Sync normale ou complète :</strong> les cases cochées s’appliquent à ce run
      uniquement (filtre éphémère). Le périmètre <strong>sauvegardé</strong> (Cocher essentiels,
      Appliquer le périmètre ou Sauver sans sync) détermine quelles bases sont retirées du disque lors
      d’une sync complète globale.
    </span>
  )
}

export function DatabasePerimeterHelp() {
  const { button, note } = useFieldHelp({
    name: 'périmètre des bases à synchroniser',
    content: <DatabasePerimeterHelpText />,
  })
  return (
    <>
      {button}
      {note && <div style={{ flexBasis: '100%' }}>{note}</div>}
    </>
  )
}
