/**
 * Affichage d'une réplique ou d'un choix : narration en italique grisé, parole à la ligne.
 * Toute vue en lecture d'un texte de dialogue passe par ici ; les champs d'édition gardent
 * le texte brut avec ses astérisques. `plain` (lentille Technique, story 20.9 lot B) : le texte
 * d'un seul tenant, sans astérisques, sans italique ni retour à la ligne.
 *
 * Sous `GeneratedTintContext` vrai (story 20.11 lot B, board `Generer`), chaque passage porte le
 * fond « généré » : texte reçu du modèle qu'aucune retouche n'a encore changé.
 */
import { Fragment, memo, useContext, type CSSProperties, type ReactNode } from 'react'
import { redesignGenerated, redesignText } from '../../theme/redesignTokens'
import { GeneratedTintContext } from './generatedTint'
import { parseDialogueLine, visibleDialogueBlocks } from '../../utils/dialogueLineBlocks'

export const DIALOGUE_NARRATION_COLOR = redesignText.secondary


/** Fond « généré » sur la ligne de texte seulement, repris à chaque retour à la ligne. */
const tintStyle: CSSProperties = {
  background: redesignGenerated.bg,
  padding: '2px 0',
  WebkitBoxDecorationBreak: 'clone',
  boxDecorationBreak: 'clone',
}

/** Fond « généré » d'un texte reçu tel quel (story 20.11 lot B). */
export function Tinted({ on, color, children }: { on: boolean; color?: string; children: ReactNode }) {
  if (!on) return <>{children}</>
  return (
    <span data-generated="" style={{ ...tintStyle, ...(color ? { color } : null) }}>
      {children}
    </span>
  )
}

export const DialogueLineText = memo(function DialogueLineText({
  text,
  narrationColor = DIALOGUE_NARRATION_COLOR,
  narrationStyle,
  plain = false,
}: {
  text: string
  /** Gris de la narration ; à ajuster sur un fond clair ou accentué. */
  narrationColor?: string
  /** Typographie propre de la narration (vue Script : sans italique 15 px sous une réplique serif). */
  narrationStyle?: CSSProperties
  /** Une seule coulée de texte : passages en ligne, séparés d'une espace, sans mise en forme. */
  plain?: boolean
}) {
  const blocks = visibleDialogueBlocks(parseDialogueLine(text))
  const tinted = useContext(GeneratedTintContext)
  if (plain) {
    // Chaque passage garde `data-text-start` : un clic y pose le curseur au même endroit du texte brut.
    return (
      <>
        {blocks.map((block, index) => (
          <Fragment key={block.start}>
            {index > 0 && ' '}
            <span data-segment={block.kind} data-text-start={block.textStart}>
              <Tinted on={tinted}>{block.text}</Tinted>
            </span>
          </Fragment>
        ))}
      </>
    )
  }
  return (
    <>
      {blocks.map((block) => (
        <span
          key={block.start}
          data-segment={block.kind}
          data-text-start={block.textStart}
          style={{
            display: 'block',
            whiteSpace: 'pre-wrap',
            ...(block.kind === 'narration'
              ? { fontStyle: 'italic', color: narrationColor, ...narrationStyle }
              : null),
          }}
        >
          <Tinted
            on={tinted}
            color={block.kind === 'narration' ? redesignGenerated.secondary : redesignGenerated.text}
          >
            {block.text}
          </Tinted>
        </span>
      ))}
    </>
  )
})
