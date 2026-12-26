import { redesignFont } from '../../theme/redesignTokens'
import { splitDigits } from './gddFichesModel'

/** Texte de la fiche, chiffres en mono (à leur taille propre, la mono paraissant plus grande). */
export function FicheDigits({ text, monoSize }: { text: string; monoSize: string }) {
  return (
    <>
      {splitDigits(text).map((segment, index) =>
        segment.mono ? (
          <span key={index} style={{ fontFamily: redesignFont.mono, fontSize: monoSize }}>
            {segment.text}
          </span>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  )
}
