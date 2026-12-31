/** Un modèle de la liste : modifier son nom et ses prix sur place, ou le supprimer (OpenRouter seulement). */
import { useState } from 'react'
import type { LLMModelResponse } from '../../types/api'
import { redesignRadius, redesignText } from '../../theme/redesignTokens'
import { groupThousands } from '../../utils/scriptPath'
import { settingsHairline } from '../settings/settingsStyles'
import { adminButton, adminField, adminFieldLabel, adminMeta, adminNumberField } from './adminStyles'

export interface LlmModelEdit {
  display_name: string
  input_price_per_1M?: number
  output_price_per_1M?: number
}

export function LlmModelRow({
  model,
  busy,
  onSave,
  onDelete,
}: {
  model: LLMModelResponse
  busy: boolean
  /** Rend `true` une fois le modèle enregistré. */
  onSave: (edit: LlmModelEdit) => Promise<boolean>
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [inputPrice, setInputPrice] = useState(0)
  const [outputPrice, setOutputPrice] = useState(0)

  const startEdit = () => {
    setName(model.display_name)
    setInputPrice(0)
    setOutputPrice(0)
    setEditing(true)
  }
  const save = async () => {
    const prices =
      inputPrice > 0 && outputPrice > 0 ? { input_price_per_1M: inputPrice, output_price_per_1M: outputPrice } : {}
    if (await onSave({ display_name: name.trim(), ...prices })) setEditing(false)
  }

  return (
    <li style={{ padding: 14, border: settingsHairline, borderRadius: redesignRadius.control }}>
      {editing ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 14 }}>
          <label style={{ ...adminFieldLabel, flex: '1 1 220px' }}>
            Nom d’affichage
            <input style={adminField} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <PriceField label="Prix d’entrée ($ par million, facultatif)" value={inputPrice} onChange={setInputPrice} />
          <PriceField label="Prix de sortie ($ par million, facultatif)" value={outputPrice} onChange={setOutputPrice} />
          <div style={{ display: 'flex', gap: 9 }}>
            <button type="button" disabled={busy} onClick={() => void save()} style={adminButton}>
              Enregistrer
            </button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)} style={adminButton}>
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={{ fontSize: '14px', fontWeight: 500, color: redesignText.strong }}>{model.display_name}</span>
            <span style={{ ...adminMeta, overflowWrap: 'anywhere' }}>
              {model.model_identifier} · {model.client_type} · {groupThousands(model.max_tokens)} tokens
            </span>
          </div>
          <div style={{ display: 'flex', gap: 9 }}>
            <button type="button" disabled={busy} aria-label={`Modifier ${model.display_name}`} onClick={startEdit} style={adminButton}>
              Modifier
            </button>
            {model.client_type === 'openrouter' && (
              <button type="button" disabled={busy} aria-label={`Supprimer ${model.display_name}`} onClick={onDelete} style={adminButton}>
                Supprimer
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

function PriceField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label style={{ ...adminFieldLabel, flex: '1 1 160px' }}>
      {label}
      <input
        style={adminNumberField}
        type="number"
        min={0}
        step={0.01}
        value={value || ''}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
