/**
 * Canvas des cartes masqué (vue Script ou Jouer de la scène, story 20.6) : une carte rendue sous
 * `display: none` ne doit pas ouvrir son champ sur une demande d'édition (story 18.5b), c'est
 * la vue affichée qui la sert.
 */
import { createContext } from 'react'

export const TextCardCanvasHiddenContext = createContext(false)
