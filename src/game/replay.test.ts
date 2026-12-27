import { describe, expect, it } from 'vitest'
import { createNewGame, revealTurn } from './engine'
import { appendReplayFrame, createReplayHistory, gameAtReplayFrame } from './replay'
import type { Player } from './types'

const players: Player[] = [
  { id: 'player-1', name: 'You' },
  { id: 'player-2', name: 'Ada' },
  { id: 'player-3', name: 'Bram' },
  { id: 'player-4', name: 'Cleo' },
]

describe('replay checkpoints', () => {
  it('restores a selected immutable state with only that point’s game log', () => {
    const initial = createNewGame(players, () => 0)
    const history = createReplayHistory(initial)
    const next = revealTurn(initial)
    const extended = appendReplayFrame(history, next, 'Turn revealed')

    expect(extended.frames[0]?.state).not.toHaveProperty('log')
    expect(gameAtReplayFrame(extended, 0)).toEqual(initial)
    expect(gameAtReplayFrame(extended, 1)).toEqual(next)
    expect(history.frames).toHaveLength(1)
  })

  it('throws when a checkpoint index is outside the replay', () => {
    const history = createReplayHistory(createNewGame(players, () => 0))

    expect(() => gameAtReplayFrame(history, -1)).toThrow('does not exist')
    expect(() => gameAtReplayFrame(history, 1)).toThrow('does not exist')
  })
})
