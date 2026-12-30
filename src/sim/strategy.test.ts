import { describe, expect, it } from 'vitest'
import { createNewGame } from '../game/engine'
import type { HandItem, Player, PlayCard, VirusCard } from '../game/types'
import { goalContext } from './strategy'

const players: Player[] = [
  { id: 'p1', name: 'Player 1' },
  { id: 'p2', name: 'Player 2' },
  { id: 'p3', name: 'Player 3' },
  { id: 'p4', name: 'Player 4' },
]

describe('goalContext', () => {
  it.each([
    { mode: 'one', expected: { p1: 1, p2: 1, p3: 0, p4: 0 } },
    { mode: 'all', expected: { p1: 2, p2: 1, p3: 0, p4: 0 } },
  ] as const)('counts exposed Viruses for $mode mode', ({ mode, expected }) => {
    const game = createNewGame(players, () => 0, { virusMovementMode: mode })
    const viruses = players.map((player) =>
      game.hands[player.id].find((item): item is VirusCard => item.kind === 'virus'),
    )
    const cards = players.map((player) =>
      game.hands[player.id].find((item): item is PlayCard => item.kind !== 'virus'),
    )
    const [p1Virus, p2Virus, p3Virus, p4Virus] = viruses
    const [p1Card, p2Card, p3Card, p4Card] = cards
    if (!p1Virus || !p2Virus || !p3Virus || !p4Virus || !p1Card || !p2Card || !p3Card || !p4Card) {
      throw new Error('Expected each player to have a card and Virus.')
    }

    const hands: Record<string, HandItem[]> = {
      p1: [
        { ...p1Virus, ownerId: 'p1', active: true },
        { ...p2Virus, ownerId: 'p1', active: false },
        p1Card,
      ],
      p2: [{ ...p3Virus, ownerId: 'p2', active: false }, p2Card],
      p3: [p3Card, { ...p4Virus, ownerId: 'p3', active: true }],
      p4: [p4Card],
    }
    const state = { ...game, virusMovementMode: mode, hands }

    expect(goalContext(state, 'p1').exposedVirusCounts).toEqual(expected)
  })
})
