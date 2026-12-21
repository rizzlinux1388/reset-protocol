import type { LogEntry, Player, VirusEvent } from './types'

export type VirusLogKind = Extract<LogEntry['kind'], `virus-${string}`>

export function virusEventLogKind(event: VirusEvent): VirusLogKind {
  return `virus-${event.type}`
}

export function formatVirusEvent(event: VirusEvent, players: readonly Player[]): string {
  const name = (playerId: string) => players.find((player) => player.id === playerId)?.name ?? playerId
  const virusLabel = (virusId: string) => {
    const number = /^virus-(\d+)$/.exec(virusId)?.[1]
    return number ? `Virus #${number}` : 'Virus'
  }
  const slot = (index: number) => `slot ${index + 1}`

  switch (event.type) {
    case 'expose':
      return `${name(event.playerId)}'s Dormant ${virusLabel(event.virusId)} was exposed by the third matching ${event.matchingValue}; ${event.fromIndex === 0 ? 'it was already at the far left' : `it moved from ${slot(event.fromIndex)} to the far left`}, and became Active.`
    case 'move': {
      const distance = event.fromIndex - event.toIndex
      return `${name(event.playerId)}'s ${virusLabel(event.virusId)} moved left ${distance} ${distance === 1 ? 'slot' : 'slots'} (${slot(event.fromIndex)} to ${slot(event.toIndex)}) after a movement spread of ${event.steps}${event.activated ? '; it became Active.' : '.'}`
    }
    case 'transfer':
      return `${name(event.fromId)}'s Active ${virusLabel(event.virusId)} transferred to ${name(event.toId)} (${slot(event.fromIndex)} to ${slot(event.toIndex)}).`
    case 'reset':
      return `${name(event.playerId)}'s Active ${virusLabel(event.virusId)} reset to the far right (${slot(event.fromIndex)} to ${slot(event.toIndex)}).`
  }
}
