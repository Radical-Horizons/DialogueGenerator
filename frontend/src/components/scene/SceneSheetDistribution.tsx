/** Ligne « Distribution » de la fiche dépliée : PNJ, PJ et lieu, avec l'ajout d'un personnage. */
import { useState, type FormEvent } from 'react'
import { useSceneTargetHeight } from '../../hooks/useSceneBinderLayout'
import { useGraphStore } from '../../store/graphStore'
import { useSceneCatalogStore } from '../../store/sceneCatalogStore'
import { redesignHairline, redesignRadius, redesignSpacing, redesignText } from '../../theme/redesignTokens'
import { entityInitials } from '../../utils/entityInitials'
import { keepsPlaceTint } from '../../utils/sceneAmbiance'
import { PLAYABLE_CHARACTERS, isForbiddenNpc, speakerKey } from '../../utils/sceneDramatis'
import { sceneRefFor, type SceneSheet } from '../../utils/sceneSheet'
import { FuzzyPickerInput } from '../shared/FuzzyPickerInput'
import { GddImageButton } from '../shared/GddImageButton'
import { SceneRemoveButton } from './SceneRemoveButton'
import { PlaceInferredMark } from './SceneSheetChips'
import { buttonStyle, chipStyle, fieldStyle, initialsStyle, monoLabel, rowStyle } from './sceneStyles'

function Initials({ name }: { name: string }) {
  return (
    <span aria-hidden="true" style={initialsStyle}>
      {entityInitials(name)}
    </span>
  )
}

export function SceneSheetDistribution({
  sheet,
  readOnly,
  imageButtons,
}: {
  sheet: SceneSheet
  readOnly: boolean
  /** Écrivain, toute ambiance : « Image… » des fiches de la distribution et du lieu (lot B). */
  imageButtons: boolean
}) {
  const updateScene = useGraphStore((state) => state.updateScene)
  const characters = useSceneCatalogStore((state) => state.characters)
  const places = useSceneCatalogStore((state) => state.places)
  const targetHeight = useSceneTargetHeight(28)
  const actionStyle = { ...buttonStyle, minHeight: targetHeight }
  const [addingCharacter, setAddingCharacter] = useState(false)
  const [characterDraft, setCharacterDraft] = useState('')

  const npcKeys = new Set(sheet.npcs.map((npc) => speakerKey(npc.name)))
  const pcKey = speakerKey(sheet.pc?.name)

  const characterOptions = characters
    .filter(
      (item) =>
        !isForbiddenNpc(item.name) &&
        !npcKeys.has(speakerKey(item.name)) &&
        speakerKey(item.name) !== pcKey,
    )
    .map((item) => ({ id: item.name, label: item.name }))
  const placeOptions = places.map((item) => ({ id: item.name, label: item.name }))
  const playerOptions = PLAYABLE_CHARACTERS.filter((name) => !npcKeys.has(speakerKey(name)))
  const currentPlayer =
    playerOptions.find((name) => speakerKey(name) === pcKey) ?? sheet.pc?.name ?? ''

  const addNpc = (raw: string) => {
    const ref = sceneRefFor(raw.trim(), characters)
    const key = speakerKey(ref.name)
    if (!key || isForbiddenNpc(ref.name) || npcKeys.has(key) || key === pcKey) return
    updateScene((current) => ({ ...current, npcs: [...current.npcs, ref] }))
    setCharacterDraft('')
    setAddingCharacter(false)
  }

  const submitCharacter = (event: FormEvent) => {
    event.preventDefault()
    addNpc(characterDraft)
  }

  const setPlace = (value: string) => {
    const match = places.find((item) => speakerKey(item.name) === speakerKey(value))
    const pageId = match?.data?.notion_page_id
    // Nom du GDD quand il correspond ; une espace en bordure garde la saisie, pour
    // pouvoir taper un nom plus long.
    const name = match && value === value.trim() ? match.name : value
    // La teinte choisie (story 20.20) suit le lieu pendant la frappe ; un autre lieu ou un lieu
    // effacé la perd.
    updateScene(
      (current) => ({
        ...current,
        place: value.trim()
          ? {
              name,
              entryId: typeof pageId === 'string' ? pageId : null,
              ...(current.place?.tint !== undefined &&
                keepsPlaceTint(current.place.name, value) && { tint: current.place.tint }),
            }
          : null,
      }),
      'place',
    )
  }

  return (
    <div role="group" aria-label="Distribution" style={rowStyle}>
      {sheet.npcs.map((npc) => (
        <span key={npc.name} style={{ ...chipStyle, paddingLeft: 4 }}>
          <Initials name={npc.name} />
          {npc.name}
          <span style={monoLabel}>PNJ</span>
          {imageButtons && npc.entryId ? <GddImageButton entryId={npc.entryId} name={npc.name} /> : null}
          {!readOnly ? (
            <SceneRemoveButton
              label={`Retirer le PNJ ${npc.name}`}
              onClick={() =>
                updateScene((current) => ({
                  ...current,
                  npcs: current.npcs.filter((item) => item.name !== npc.name),
                }))
              }
            />
          ) : null}
        </span>
      ))}
      {sheet.npcs.length === 0 ? (
        <span style={{ fontSize: '12.5px', color: redesignText.muted }}>PNJ à préciser</span>
      ) : null}
      <span style={{ fontSize: '12.5px', color: redesignText.muted }}>face à</span>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
        <span style={monoLabel}>PJ</span>
        <select
          aria-label="PJ"
          value={currentPlayer}
          disabled={readOnly}
          onChange={(event) => {
            const name = event.target.value
            updateScene((current) => ({
              ...current,
              pc: name ? sceneRefFor(name, characters) : null,
            }))
          }}
          style={{ ...fieldStyle, height: targetHeight, borderRadius: redesignRadius.chip, padding: '0 9px' }}
        >
          <option value="">à préciser</option>
          {currentPlayer && !playerOptions.some((name) => name === currentPlayer) ? (
            <option value={currentPlayer}>{currentPlayer}</option>
          ) : null}
          {playerOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {imageButtons && sheet.pc?.entryId ? <GddImageButton entryId={sheet.pc.entryId} name={sheet.pc.name} /> : null}
      <span
        aria-hidden="true"
        style={{ width: 1, height: 16, margin: '0 5px', background: redesignHairline.strong }}
      />
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: redesignSpacing.sm }}>
        <span style={monoLabel}>Lieu</span>
        <div style={{ width: 236 }}>
          <FuzzyPickerInput
            data-testid="scene-sheet-place"
            data-store-undo
            value={sheet.place?.name ?? ''}
            onChange={setPlace}
            options={placeOptions}
            disabled={readOnly}
            placeholder="Où se passe la scène ?"
          />
        </div>
        {sheet.place?.inferred && sheet.place.name.trim() ? <PlaceInferredMark /> : null}
      </label>
      {imageButtons && sheet.place?.entryId ? (
        <GddImageButton entryId={sheet.place.entryId} name={sheet.place.name} />
      ) : null}
      {!readOnly && !addingCharacter ? (
        <button type="button" onClick={() => setAddingCharacter(true)} style={actionStyle}>
          + Personnage
        </button>
      ) : null}
      {!readOnly && addingCharacter ? (
        <form onSubmit={submitCharacter} style={{ display: 'inline-flex', gap: redesignSpacing.xs }}>
          <div style={{ width: 220 }}>
            <FuzzyPickerInput
              data-testid="scene-sheet-add-character"
              value={characterDraft}
              onChange={setCharacterDraft}
              onSelect={addNpc}
              options={characterOptions}
              placeholder="Nom du PNJ"
            />
          </div>
          <button type="submit" style={actionStyle}>
            Ajouter
          </button>
          <button
            type="button"
            onClick={() => {
              setCharacterDraft('')
              setAddingCharacter(false)
            }}
            style={actionStyle}
          >
            Annuler
          </button>
        </form>
      ) : null}
    </div>
  )
}
