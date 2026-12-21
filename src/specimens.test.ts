import { describe, expect, it } from 'vitest'
import { createSpecimenAssignments, SPECIMENS, specimenFormForId } from './specimens'

describe('specimen artwork assignments', () => {
  it('assigns successive Virus ids across all five designs', () => {
    const ids = ['virus-1', 'virus-2', 'virus-3', 'virus-4']
    const firstDeal = createSpecimenAssignments(ids, () => 0)
    const secondDeal = createSpecimenAssignments(ids, () => 0.8)
    const usedForms = new Set([...Object.values(firstDeal), ...Object.values(secondDeal)])

    expect(new Set(Object.values(firstDeal)).size).toBe(ids.length)
    expect([...usedForms].sort()).toEqual(SPECIMENS.map((specimen) => specimen.id).sort())
    expect(specimenFormForId('virus-5')).toBe('asymmetrical')
  })
})
