/**
 * Pièces communes du rail « ÉTAT DE LA PARTIE » (vue Jouer) : section, libellé, nombre éditable,
 * barre centrée.
 */
import { useState } from 'react'
import { useSceneTargetHeight } from '../../../hooks/useSceneBinderLayout'
import { redesignHairline } from '../../../theme/redesignTokens'
import { numberInputStyle } from './playModel'

/**
 * Nombre éditable du rail : le brouillon reste tel que tapé (vide, « - ») ; seule une valeur finie
 * part dans l'état de la partie (ramenée dans `[min, max]`, et le champ la montre ainsi), et une saisie invalide reprend la
 * valeur courante en quittant le champ. Hors saisie, le champ montre la valeur du rendu même :
 * recopiée par un effet, elle avait une image de retard après un choix.
 */
export function RailNumberInput({
  label,
  value,
  onValue,
  width = 40,
  min,
  max,
}: {
  label: string
  value: number
  onValue: (value: number) => void
  width?: number
  min?: number
  max?: number
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const height = useSceneTargetHeight(24)
  const parse = (text: string) => (text.trim() === '' ? NaN : Number(text))
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))
  return (
    <input
      type="number"
      className="dg-rail-number"
      aria-label={label}
      min={min}
      max={max}
      value={draft ?? String(value)}
      onChange={(event) => {
        const text = event.target.value
        setDraft(text)
        const parsed = parse(text)
        if (!Number.isFinite(parsed)) return
        const kept = clamp(parsed)
        onValue(kept)
        // Hors bornes : le champ montre la valeur gardée, pas la saisie.
        if (kept !== parsed) setDraft(String(kept))
      }}
      onBlur={() => setDraft(null)}
      // Jamais plus étroit que haut : au doigt, le champ fait 44 px des deux côtés.
      style={{ ...numberInputStyle, width: Math.max(width, height), height }}
    />
  )
}

/**
 * Barre centrée sur 0 (board `Jouer`) : graduation au milieu, remplissage vers la droite pour une
 * valeur positive, vers la gauche pour une négative, borné à `limit`.
 */
export function CenteredBar({ value, limit, color }: { value: number; limit: number; color: string }) {
  const span = (Math.min(limit, Math.abs(value)) / limit) * 50
  return (
    <span aria-hidden="true" style={{ position: 'relative', height: 4, borderRadius: 99, background: redesignHairline.strong }}>
      <span style={{ position: 'absolute', left: '50%', top: -3, width: 1, height: 10, background: redesignHairline.keycap }} />
      <span
        style={{
          position: 'absolute',
          top: 0,
          height: 4,
          borderRadius: 99,
          left: `${value >= 0 ? 50 : 50 - span}%`,
          width: `${span}%`,
          background: color,
        }}
      />
    </span>
  )
}

