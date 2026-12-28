import { describe, it, expect } from 'vitest'
import {

  unityPathToFormField,
  extractValidationIssuesFromApiError,
  type ValidationReportRow,
} from './documentValidationFieldErrors'

/** Erreurs de champ d'un enregistrement refusé avec ce rapport. */
const fieldErrorsOf = (validationReport: ValidationReportRow[], unityNodes: Array<{ id?: string }>) =>
  extractValidationIssuesFromApiError({ response: { status: 400, data: { validationReport } } }, unityNodes).fieldErrors

describe('documentValidationFieldErrors', () => {

  it('maps structured row to form field', () => {
    const nodes = [{ id: 'START' }]
    const errors = fieldErrorsOf(
      [
        {
          code: 'schema_pattern',
          message: 'Le test de la réponse 1 est mal écrit.',
          path: 'nodes.0.choices.0.test',
        },
      ],
      nodes,
    )
    expect(errors).toHaveLength(1)
    expect(errors[0].nodeId).toBe('START')
    expect(errors[0].field).toBe('choices.0.test')
  })

  it('unityPathToFormField strips node index', () => {
    expect(unityPathToFormField('nodes.0.consequences.flag')).toBe('consequences.flag')
  })

  it('ne devine jamais le champ depuis le texte : une ligne sans chemin reste une erreur générale', () => {
    const message = "Erreur schéma Unity : champ 'choices' — trop de réponses"
    const { fieldErrors, unmappedMessages } = extractValidationIssuesFromApiError(
      { response: { status: 400, data: { validationReport: [{ message }] } } },
      [{ id: 'START' }],
    )
    expect(fieldErrors).toEqual([])
    expect(unmappedMessages).toEqual([message])
  })

  it('maps choices array errors to the choices section', () => {
    const nodes = [{ id: 'START' }]
    const errors = fieldErrorsOf(
      [
        {
          code: 'schema_max_items',
          message: 'Trop de choix : maximum 4 choix autorisés en mode cutscene.',
          path: 'nodes.0.choices',
        },
      ],
      nodes,
    )
    expect(errors).toHaveLength(1)
    expect(errors[0].nodeId).toBe('START')
    expect(errors[0].field).toBe('choices')
    expect(errors[0].message).toContain('maximum 4')
  })

  it('reconnaît un test hors format à son code, pas à son texte', () => {
    const path = 'nodes.0.choices.0.test'
    const message = 'Le test « Raison+Pas feutrés:9 » contient un espace'
    const [byCode] = fieldErrorsOf([{ code: 'schema_pattern_test', message, path }], [{ id: 'START' }])
    const [byText] = fieldErrorsOf([{ message, path }], [{ id: 'START' }])
    expect(byCode).toMatchObject({
      field: 'choices.0.test',
      message: 'Format attendu : Attribut+Compétence:DD, sans espace.',
    })
    expect(byText.message).toBe(message)
  })

  it('extracts structured_errors from API error envelope', () => {
    const err = {
      response: {
        data: {
          error: {
            message: 'Le dialogue Unity contient des erreurs de validation',
            details: {
              structured_errors: [
                {
                  code: 'schema_pattern',
                  message: 'Format test invalide',
                  path: 'nodes.0.choices.0.test',
                  node_id: 'START',
                },
              ],
            },
          },
        },
      },
    }
    const { fieldErrors } = extractValidationIssuesFromApiError(err, [{ id: 'START' }])
    expect(fieldErrors[0]?.field).toBe('choices.0.test')
    expect(fieldErrors[0]?.message).toContain('Format test')
  })

  it('extracts validationReport from PUT document 400 envelope', () => {
    const err = {
      response: {
        status: 400,
        data: {
          validationReport: [
            {
              code: 'schema_pattern_test',
              message:
                "Format attendu : Attribut+Compétence:DD — « Création d'artefacts » contient un espace",
              path: 'nodes.0.choices.0.test',
            },
          ],
          message: 'Validation export échouée',
        },
      },
    }
    const graphNodes = [
      { id: 'START', type: 'dialogueNode', position: { x: 0, y: 0 }, data: {} },
    ] as import('reactflow').Node[]
    const { fieldErrors } = extractValidationIssuesFromApiError(
      err,
      [{ id: 'START' }],
      graphNodes,
    )
    expect(fieldErrors[0]?.field).toBe('choices.0.test')
    expect(fieldErrors[0]?.nodeId).toBe('START')
  })
})
