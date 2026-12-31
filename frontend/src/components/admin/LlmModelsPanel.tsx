import { FormEvent, useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { listLLMModels } from '../../api/config'
import {
  createLLMModel,
  deleteLLMModel,
  updateLLMModel,
} from '../../api/llmModelsAdmin'
import type { LLMModelResponse } from '../../types/api'
import { getErrorMessage, readApiError } from '../../types/errors'
import { adminBlock, adminBlockTitle, adminError, adminField, adminFieldLabel, adminNumberField, adminPrimaryButton } from './adminStyles'
import { LlmModelRow, type LlmModelEdit } from './LlmModelRow'

export function LlmModelsPanel() {
  const navigate = useNavigate()
  const [models, setModels] = useState<LLMModelResponse[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [apiIdentifier, setApiIdentifier] = useState('aion-labs/aion-2.0')
  const [displayName, setDisplayName] = useState('Aion 2.0 (OpenRouter)')
  const [maxTokens, setMaxTokens] = useState(32000)
  const [inputPrice, setInputPrice] = useState(0.8)
  const [outputPrice, setOutputPrice] = useState(1.6)

  const load = useCallback(async () => {
    try {
      const data = await listLLMModels()
      setModels(data.models || [])
      setError(null)
    } catch (err) {
      if (readApiError(err).status === 403) {
        navigate('/')
        return
      }
      setError(getErrorMessage(err))
    }
  }, [navigate])

  useEffect(() => {
    void load()
  }, [load])

  const onCreate = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await createLLMModel({
        api_identifier: apiIdentifier.trim(),
        display_name: displayName.trim(),
        client_type: 'openrouter',
        max_tokens: maxTokens,
        input_price_per_1M: inputPrice,
        output_price_per_1M: outputPrice,
      })
      await load()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const onSaveEdit = async (id: string, edit: LlmModelEdit) => {
    setBusy(true)
    setError(null)
    try {
      await updateLLMModel(id, edit)
      await load()
      return true
    } catch (err) {
      setError(getErrorMessage(err))
      return false
    } finally {
      setBusy(false)
    }
  }

  const onDelete = async (id: string) => {
    if (!window.confirm(`Supprimer le modèle « ${id} » ?`)) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      await deleteLLMModel(id)
      await load()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ maxWidth: 960 }}>
      {error && (
        <p role="alert" style={adminError}>
          {error}
        </p>
      )}

      <form
        onSubmit={onCreate}
        aria-labelledby="llm-model-new"
        style={{
          ...adminBlock,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
          alignItems: 'end',
          gap: 14,
        }}
      >
        <h2 id="llm-model-new" style={{ ...adminBlockTitle, margin: 0, gridColumn: '1 / -1' }}>
          AJOUTER UN MODÈLE OPENROUTER
        </h2>
        <label style={adminFieldLabel}>
          Identifiant API
          <input
            style={adminField}
            value={apiIdentifier}
            onChange={(e) => setApiIdentifier(e.target.value)}
            required
            placeholder="aion-labs/aion-2.0"
          />
        </label>
        <label style={adminFieldLabel}>
          Nom d’affichage
          <input style={adminField} value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        <label style={adminFieldLabel}>
          Longueur maximale (tokens)
          <input
            style={adminNumberField}
            type="number"
            min={256}
            value={maxTokens}
            onChange={(e) => setMaxTokens(Number(e.target.value))}
          />
        </label>
        <label style={adminFieldLabel}>
          Prix d’entrée ($ par million de tokens)
          <input
            style={adminNumberField}
            type="number"
            min={0}
            step={0.01}
            value={inputPrice}
            onChange={(e) => setInputPrice(Number(e.target.value))}
          />
        </label>
        <label style={adminFieldLabel}>
          Prix de sortie ($ par million de tokens)
          <input
            style={adminNumberField}
            type="number"
            min={0}
            step={0.01}
            value={outputPrice}
            onChange={(e) => setOutputPrice(Number(e.target.value))}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="dg-btn-primary"
          style={{ ...adminPrimaryButton, justifySelf: 'start', cursor: busy ? 'wait' : undefined }}
        >
          Ajouter
        </button>
      </form>

      <section aria-labelledby="llm-model-list" style={adminBlock}>
        <h2 id="llm-model-list" style={adminBlockTitle}>
          MODÈLES DISPONIBLES
        </h2>
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 9 }}>
          {models.map((model) => (
            <LlmModelRow
              key={model.model_identifier}
              model={model}
              busy={busy}
              onSave={(edit) => onSaveEdit(model.model_identifier, edit)}
              onDelete={() => void onDelete(model.model_identifier)}
            />
          ))}
        </ul>
      </section>
    </div>
  )
}
