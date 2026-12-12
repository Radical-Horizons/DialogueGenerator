/**
 * Règles du jeu par défaut : page Générer et générations de la scène (story 20.27 lot C).
 * Hors du store de la page Générer : les Réglages le lisent sans charger ce store, que beaucoup
 * de suites simulent.
 */
export const defaultGameRules = [
  'Influence et Respect ne doivent être utilisés que si la relation avec le PNJ le justifie.',
  'Axes de réputation disponibles: Admiration, Prestige, Crainte.',
  'Quand c’est pertinent, proposer des choix liés aux traits requis et aux gains systémiques plutôt que de les injecter artificiellement.',
  'Viser un équilibre raisonnable entre options sociales (Influence/Respect), à effets de réputation et neutres selon la scène.',
].join('\n')
