import { describe, expect, it } from 'vitest'
import {
  formatAttributeSkillTest,
  isCompleteAttributeSkillTest,
  localAttributeSkillTestFieldError,
  parseAttributeSkillTest,
  catalogTestValue,
  compactCatalogToken,
} from './attributeSkillTest'

describe('attributeSkillTest', () => {
  it('parse un test complet', () => {
    expect(parseAttributeSkillTest('Raison+Rhétorique:8')).toEqual({
      attribute: 'Raison',
      skill: 'Rhétorique',
      dc: '8',
    })
  })

  it('parse une compétence avec espace', () => {
    expect(parseAttributeSkillTest('Raison+Création d’artefacts:10')).toEqual({
      attribute: 'Raison',
      skill: 'Création d’artefacts',
      dc: '10',
    })
  })

  it('compose le format Unity', () => {
    expect(
      formatAttributeSkillTest({ attribute: 'Raison', skill: 'Rhétorique', dc: '8' }),
    ).toBe('Raison+Rhétorique:8')
  })

  it('signale un espace dans la compétence', () => {
    expect(localAttributeSkillTestFieldError('skill', 'Création d’artefacts')).toContain('espace')
  })

  it('valide un test complet sans espace', () => {
    expect(
      isCompleteAttributeSkillTest({ attribute: 'Raison', skill: 'Rhétorique', dc: '8' }),
    ).toBe(true)
  })

  it('saisie libre : le nom perd ses espaces, comme l’id Unity', () => {
    expect(compactCatalogToken(' Armes de Poing ')).toBe('ArmesdePoing')
  })

  it('un test ne s’écrit que complet et au catalogue, sous ses ids Unity (story 20.19)', () => {
    const catalog = {
      attributes: [{ id: 'Intelligence', label: 'Intelligence' }],
      skills: [
        { id: 'Créationd\'artefacts', label: 'Création d\'artefacts' },
        { id: 'Rhétorique', label: 'Rhétorique' },
      ],
    }
    expect(catalogTestValue('intelligence+Création d\'artefacts:8', catalog)).toBe('Intelligence+Créationd\'artefacts:8')
    expect(catalogTestValue('Intelligence+Rhetorik:8', catalog)).toBeNull()
    // Partie restée celle du test au document : gardée telle quelle, même hors catalogue.
    expect(catalogTestValue('Intelligence+Rhetorik:9', catalog, 'Intelligence+Rhetorik:8')).toBe('Intelligence+Rhetorik:9')
    expect(catalogTestValue('Intelligence+Rhetorikk:9', catalog, 'Intelligence+Rhetorik:8')).toBeNull()
    expect(catalogTestValue('Raison+Rhétorique:8', catalog)).toBeNull()
    expect(catalogTestValue('Intelligence+Rhétorique:', catalog)).toBeNull()
    expect(catalogTestValue('Raison+Rhetorik:8', null)).toBe('Raison+Rhetorik:8')
    expect(catalogTestValue('Raison+Rhétorique:8', { attributes: [], skills: catalog.skills })).toBe('Raison+Rhétorique:8')
  })
})
