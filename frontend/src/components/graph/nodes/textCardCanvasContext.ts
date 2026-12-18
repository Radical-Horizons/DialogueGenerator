/**
 * Canvas des cartes masqué (vue Script ou Jouer de la scène, story 20.6) : une carte rendue sous
 * `display: none` ne doit pas ouvrir son champ sur une demande d'édition (story 18.5b), c'est
 * la vue affichée qui la sert.
 */
import { createContext } from 'react'

export const TextCardCanvasHiddenContext = createContext(false)

/**
 * Canvas des cartes en lecture au téléphone (story 20.18 lot A, README § 12) : les cartes se lisent
 * comme pour un invité (`sceneReadOnly`), sans glisser, lien, champ, suppression ni menu d'édition.
 * Le Script, lui, reste écrivable : ce n'est pas `useSceneReadOnly`.
 */
export const TextCardCanvasReadOnlyContext = createContext(false)
