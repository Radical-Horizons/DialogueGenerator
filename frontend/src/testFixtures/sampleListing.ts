/** Résumé de la scène d'exemple, tel que le listing l'envoie à part. */
import type { SampleSceneListing } from '../types/api'
import { SAMPLE_SCENE_ID } from '../utils/sampleScene'

export const SAMPLE_LISTING: SampleSceneListing = {
  document_id: SAMPLE_SCENE_ID,
  title: 'Le passeur du gué',
  reply_count: 11,
  ending_count: 17,
  excerpt: 'Le gué est pris. Reviens avec le jour.',
  cast: [
    { name: 'Orvan Teil', role: 'npc' },
    { name: 'Eonundé Alinen-Egan', role: 'pc' },
  ],
  place_name: 'Gué aux Cordes',
  place_tint: 'ardoise',
}
