import { secondaryText } from './homeStyles'

export function ErrorLine({ message }: { message: string }) {
  return (
    <p role="alert" data-testid="scene-home-error" style={{ ...secondaryText, fontSize: '12.5px' }}>
      {message}
    </p>
  )
}
