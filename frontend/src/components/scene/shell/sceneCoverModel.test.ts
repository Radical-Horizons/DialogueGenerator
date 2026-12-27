import { describe, expect, it } from 'vitest'
import type { GddImageEntry } from '../../../api/gddImages'
import type { UnityDialogueMetadata } from '../../../types/api'
import { placeTint } from '../../../utils/sceneAmbiance'
import {
  COVER_NO_PLACE_LABEL,
  COVER_PORTRAIT_NO_PLACE_LABEL,
  sceneCover,
  sceneCoverWantsIndex,
} from './sceneCoverModel'

const SCENE_ID = 'a'.repeat(32)
const PLACE_ID = 'b'.repeat(32)
const GRISH_ID = 'c'.repeat(32)
const ZAEHRIA_ID = 'd'.repeat(32)

function scene(patch: Partial<UnityDialogueMetadata> = {}): UnityDialogueMetadata {
  return {
    filename: 'forgeron.json',
    file_path: '/x/forgeron.json',
    size_bytes: 10,
    modified_time: '2026-12-18T10:00:00',
    place_name: 'Caravane-atelier',
    place_tint: null,
    place_entry_id: PLACE_ID,
    scene_entry_id: SCENE_ID,
    cast: [
      { name: "Grish T'vok", role: 'npc', entry_id: GRISH_ID },
      { name: "Zaehria Neth'Varu", role: 'npc', entry_id: ZAEHRIA_ID },
      { name: 'Uresaïr', role: 'pc', entry_id: null },
    ],
    ...patch,
  }
}

const entry: GddImageEntry = { version: 'v1', source: 'manual' }
const indexOf = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, entry]))

describe('sceneCover (story 20.20 lot C)', () => {
  it('Pleine : illustration de la fiche Scène avant tout', () => {
    const cover = sceneCover(scene(), { level: 'pleine', index: indexOf(SCENE_ID, PLACE_ID, GRISH_ID), canWrite: true })
    expect(cover).toMatchObject({ kind: 'illustration', entryId: SCENE_ID, label: 'CARAVANE-ATELIER', dashed: false })
    expect(cover.tint).toBe(placeTint({ name: 'Caravane-atelier' }))
  })

  it('Pleine : sans image de la Scène, celle du lieu', () => {
    const cover = sceneCover(scene(), { level: 'pleine', index: indexOf(PLACE_ID, GRISH_ID), canWrite: true })
    expect(cover).toMatchObject({ kind: 'illustration', entryId: PLACE_ID, alt: 'Caravane-atelier' })
  })

  it('Pleine : lieu sans image ⇒ portrait du premier PNJ illustré', () => {
    const cover = sceneCover(scene(), { level: 'pleine', index: indexOf(ZAEHRIA_ID), canWrite: true })
    expect(cover).toMatchObject({ kind: 'portrait', entryId: ZAEHRIA_ID, initials: 'ZN', alt: "Zaehria Neth'Varu" })
    expect(cover.label).toBe('CARAVANE-ATELIER')
  })

  it('Pleine : aucune image ⇒ initiales du premier PNJ sur la teinte', () => {
    const cover = sceneCover(scene(), { level: 'pleine', index: {}, canWrite: true })
    expect(cover).toMatchObject({ kind: 'initials', entryId: null, initials: 'GT', dashed: false })
  })

  it('Pleine, index pas encore chargé : initiales (aucun saut ensuite, même place)', () => {
    expect(sceneCover(scene(), { level: 'pleine', index: null, canWrite: true }).kind).toBe('initials')
  })

  it('Réduite : initiales sur la teinte, jamais d’image même connue', () => {
    const cover = sceneCover(scene(), { level: 'reduite', index: indexOf(SCENE_ID, PLACE_ID, GRISH_ID), canWrite: true })
    expect(cover).toMatchObject({ kind: 'initials', entryId: null, initials: 'GT' })
    expect(cover.tint).not.toBeNull()
  })

  it('Aucune : pas de couverture', () => {
    expect(sceneCover(scene(), { level: 'aucune', index: indexOf(SCENE_ID), canWrite: true }).kind).toBe('none')
  })

  it('Sans lieu : pas de teinte, initiales en pointillé, « lieu et portrait à renseigner »', () => {
    const cover = sceneCover(scene({ place_name: null, place_entry_id: null, scene_entry_id: null }), {
      level: 'pleine',
      index: {},
      canWrite: true,
    })
    expect(cover).toMatchObject({ kind: 'initials', tint: null, dashed: true, label: COVER_NO_PLACE_LABEL })
  })

  it('Portrait sans lieu : « lieu à renseigner »', () => {
    const cover = sceneCover(scene({ place_name: null, place_entry_id: null, scene_entry_id: null }), {
      level: 'pleine',
      index: indexOf(GRISH_ID),
      canWrite: true,
    })
    expect(cover).toMatchObject({ kind: 'portrait', tint: null, label: COVER_PORTRAIT_NO_PLACE_LABEL })
  })

  it('Sans lieu, pour un invité : rien à renseigner, aucun mot', () => {
    const bare = scene({ place_name: null, place_entry_id: null, scene_entry_id: null })
    for (const index of [{}, indexOf(GRISH_ID)]) {
      expect(sceneCover(bare, { level: 'pleine', index, canWrite: false }).label).toBe('')
    }
    expect(sceneCover(scene(), { level: 'pleine', index: {}, canWrite: false }).label).toBe('CARAVANE-ATELIER')
  })

  it('Teinte choisie : reprise ; inconnue : celle du nom', () => {
    expect(sceneCover(scene({ place_tint: 'ardoise' }), { level: 'reduite', index: null, canWrite: true }).tint).toBe('ardoise')
    expect(sceneCover(scene({ place_tint: 'turquoise' }), { level: 'reduite', index: null, canWrite: true }).tint).toBe(
      placeTint({ name: 'Caravane-atelier' }),
    )
  })

  it('Sans fiche : initiales du premier locuteur', () => {
    const cover = sceneCover(scene({ cast: null, speakers: ["Korga l'Effritée"], place_name: null }), {
      level: 'reduite',
      index: null,
      canWrite: true,
    })
    expect(cover.initials).toBe('KE')
  })

  it('Sans fiche : portrait du locuteur reconnu par le serveur (`speaker_entries`)', () => {
    const cover = sceneCover(
      scene({
        cast: null,
        place_name: null,
        place_entry_id: null,
        scene_entry_id: null,
        speakers: ['Inconnu', "Grish T'vok, le forgeron"],
        speaker_entries: { "Grish T'vok, le forgeron": GRISH_ID },
      }),
      { level: 'pleine', index: indexOf(GRISH_ID), canWrite: true },
    )
    expect(cover).toMatchObject({ kind: 'portrait', entryId: GRISH_ID, alt: "Grish T'vok, le forgeron" })
  })

  it('Seul le PJ a un portrait : la couverture le montre plutôt que des initiales', () => {
    const PC_ID = 'e'.repeat(32)
    const cover = sceneCover(
      scene({
        cast: null,
        place_name: null,
        place_entry_id: null,
        scene_entry_id: null,
        speakers: ['Uresaïr'],
        speaker_entries: { 'Uresaïr': PC_ID },
      }),
      { level: 'pleine', index: indexOf(PC_ID), canWrite: true },
    )
    expect(cover).toMatchObject({ kind: 'portrait', entryId: PC_ID, alt: 'Uresaïr', initials: 'U' })
  })

  it('Un PNJ illustré passe avant le PJ', () => {
    const PC_ID = 'e'.repeat(32)
    const cover = sceneCover(
      scene({
        place_entry_id: null,
        scene_entry_id: null,
        cast: [
          { name: "Grish T'vok", role: 'npc', entry_id: GRISH_ID },
          { name: 'Uresaïr', role: 'pc', entry_id: PC_ID },
        ],
      }),
      { level: 'pleine', index: indexOf(GRISH_ID, PC_ID), canWrite: true },
    )
    expect(cover).toMatchObject({ kind: 'portrait', entryId: GRISH_ID })
  })

  it('Nom libre de la fiche reconnu par le serveur : son portrait', () => {
    const cover = sceneCover(
      scene({
        place_entry_id: null,
        scene_entry_id: null,
        cast: [{ name: 'Grish', role: 'npc', entry_id: null }],
        speaker_entries: { Grish: GRISH_ID },
      }),
      { level: 'pleine', index: indexOf(GRISH_ID), canWrite: true },
    )
    expect(cover).toMatchObject({ kind: 'portrait', entryId: GRISH_ID })
  })

  it("index demandé seulement si une fiche de l'accueil a un identifiant", () => {
    expect(sceneCoverWantsIndex([scene()])).toBe(true)
    expect(
      sceneCoverWantsIndex([
        scene({ place_entry_id: null, scene_entry_id: null, cast: [{ name: 'Libre', role: 'npc', entry_id: null }] }),
      ]),
    ).toBe(false)
    expect(
      sceneCoverWantsIndex([
        scene({ place_entry_id: null, scene_entry_id: null, cast: null, speaker_entries: { Libre: GRISH_ID } }),
      ]),
    ).toBe(true)
  })
})
