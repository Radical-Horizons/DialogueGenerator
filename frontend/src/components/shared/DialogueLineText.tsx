/**
 * Affichage d'une réplique ou d'un choix : narration en italique grisé, parole à la ligne.
 * Toute vue en lecture d'un texte de dialogue passe par ici ; les champs d'édition gardent
 * le texte brut avec ses astérisques. `plain` (lentille Technique, story 20.9 lot B) : le texte
 * d'un seul tenant, sans astérisques, sans italique ni retour à la ligne.
 */
import { Fragment, memo, type CSSProperties } from 'react'
import { redesignText } from '../../theme/redesignTokens'
import { parseDialogueLine, visibleDialogueBlocks } from '../../utils/dialogueLineBlocks'

export const DIALOGUE_NARRATION_COLOR = redesignText.secondary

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
  if (plain) {
    // Chaque passage garde `data-text-start` : un clic y pose le curseur au même endroit du texte brut.
    return (
      <>
        {blocks.map((block, index) => (
          <Fragment key={block.start}>
            {index > 0 && ' '}
            <span data-segment={block.kind} data-text-start={block.textStart}>
              {block.text}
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
          {block.text}
        </span>
      ))}
    </>
  )
})
