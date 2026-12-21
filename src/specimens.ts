export const SPECIMENS = [
  { id: 'round', label: 'round', color: '#d5a52f' },
  { id: 'flowing', label: 'flowing', color: '#5489a9' },
  { id: 'curled', label: 'curled', color: '#c77c91' },
  { id: 'lobed', label: 'lobed', color: '#a94d3e' },
  { id: 'asymmetrical', label: 'asymmetrical', color: '#789b48' },
] as const

export type SpecimenForm = (typeof SPECIMENS)[number]['id']

export function createSpecimenAssignments(
  ids: readonly string[],
  random: () => number = Math.random,
): Record<string, SpecimenForm> {
  const offset = Math.floor(random() * SPECIMENS.length)
  return Object.fromEntries(
    ids.map((id, index) => [id, SPECIMENS[(offset + index) % SPECIMENS.length].id]),
  )
}

export function specimenFormForId(id: string): SpecimenForm {
  const gameVirusId = /^virus-(\d+)$/.exec(id)
  if (gameVirusId) {
    const index = Math.max(0, Number(gameVirusId[1]) - 1) % SPECIMENS.length
    return SPECIMENS[index].id
  }

  const hash = Array.from(id).reduce((total, character) => total + character.charCodeAt(0), 0)
  return SPECIMENS[hash % SPECIMENS.length].id
}

export function specimenLabel(form: SpecimenForm): string {
  return SPECIMENS.find((specimen) => specimen.id === form)?.label ?? SPECIMENS[0].label
}
