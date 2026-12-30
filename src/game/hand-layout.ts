export interface HandLayoutItem {
  id: string
  active: boolean
}

export interface HandItemPosition {
  row: number
  index: number
  active: boolean
}

export function layoutHandPositions(
  rows: readonly (readonly HandLayoutItem[])[],
): Map<string, HandItemPosition> {
  const positions = new Map<string, HandItemPosition>()
  rows.forEach((row, rowIndex) =>
    row.forEach((item, index) => positions.set(item.id, { row: rowIndex, index, active: item.active })),
  )
  return positions
}
