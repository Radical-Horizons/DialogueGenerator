import { secondaryText } from './homeStyles'

export function ErrorLine({ message }: { message: string }) {
  return (
    <p role="alert" data-testid="scene-home-error" style={{ ...secondaryText, fontSize: '12.5px' }}>
      {message}
    </p>
  )
}

/** Avis en tête de l'Accueil (scène demandée introuvable). */
export function NoticeLine({ message }: { message: string }) {
  return (
    <p role="alert" style={{ ...secondaryText, fontSize: '13px' }}>
      {message}
    </p>
  )
}
