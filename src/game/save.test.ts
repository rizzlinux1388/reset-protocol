import { describe, expect, it } from 'vitest'
import { createNewGame, revealTurn } from './engine'
import { appendReplayFrame, createReplayHistory } from './replay'
import { MATCH_SAVE_KEY, readMatchSave, writeMatchSave } from './save'
import type { Player } from './types'

const players: Player[] = [
  { id: 'player-1', name: 'You' },
  { id: 'player-2', name: 'Ada' },
  { id: 'player-3', name: 'Bram' },
  { id: 'player-4', name: 'Cleo' },
]

function createStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  }
}

describe('match save storage', () => {
  it('round-trips the game state and resume metadata', () => {
    const storage = createStorage()
    const game = createNewGame(players, () => 0, {
      virusAbilitiesEnabled: true,
      debugVirusAbility: "expose-virus",
    });
    const replayHistory = appendReplayFrame(
      createReplayHistory(game),
      revealTurn(game),
      'Turn revealed',
    )
    
    const result = writeMatchSave({
      game,
      seenTrick: 0,
      difficulty: 'hard',
      specimenAssignments: { 'virus-1': 'round' },
      replayHistory,
    }, storage)

    expect(result.status).toBe('saved')
    expect(readMatchSave(storage)).toMatchObject({
      status: 'saved',
      save: {
        game,
        seenTrick: 0,
        difficulty: 'hard',
        specimenAssignments: { 'virus-1': 'round' },
        replayHistory,
      },
    })
  })

  it('rejects malformed replay checkpoints', () => {
    const game = createNewGame(players, () => 0)
    const replayHistory = createReplayHistory(game)
    const invalidHistory = {
      ...replayHistory,
      frames: [{ ...replayHistory.frames[0], logLength: replayHistory.log.length + 1 }],
    }
    const storage = createStorage()
    writeMatchSave({
      game,
      seenTrick: 0,
      difficulty: 'normal',
      replayHistory: invalidHistory,
    }, storage)

    expect(readMatchSave(storage)).toMatchObject({ status: 'invalid' })
  })

  it('loads earlier saves with Virus Abilities disabled', () => {
    const game = createNewGame(players, () => 0)
    const legacyGame: Record<string, unknown> = { ...game }
    for (const key of [
      'virusAbilitiesEnabled',
      'debugVirusAbility',
      'roundVirusAbility',
      'trickStartCaptured',
      'trickHierarchyReversed',
      'abilityUsedPlayerIds',
      'pendingAbilityDestroyPlayerId',
    ]) {
      delete legacyGame[key]
    }
    legacyGame.lastOutcome = {
      winnerId: null,
      highestValue: null,
      lowestValue: null,
      canceled: true,
      exposedPlayerIds: [],
      canceledPlayerIds: [],
      virusEvents: [],
      handsBefore: {},
    }
    const storage = createStorage({
      [MATCH_SAVE_KEY]: JSON.stringify({
        version: 1,
        savedAt: Date.now(),
        game: legacyGame,
        seenTrick: 0,
        difficulty: 'normal',
      }),
    })

    expect(readMatchSave(storage)).toMatchObject({
      status: 'saved',
      save: {
        game: {
          virusAbilitiesEnabled: false,
          debugVirusAbility: null,
          roundVirusAbility: null,
          trickStartCaptured: false,
          trickHierarchyReversed: false,
          abilityUsedPlayerIds: [],
          pendingAbilityDestroyPlayerId: null,
          lastOutcome: { hierarchyReversed: false },
        },
      },
    })
  })

  it('rejects malformed or unsupported saves', () => {
    const storage = createStorage({
      [MATCH_SAVE_KEY]: JSON.stringify({ version: 2, game: {} }),
    })

    expect(readMatchSave(storage)).toMatchObject({ status: 'invalid' })

    const malformedState = createNewGame(players, () => 0)
    const brokenStorage = createStorage({
      [MATCH_SAVE_KEY]: JSON.stringify({
        version: 1,
        savedAt: Date.now(),
        game: { ...malformedState, hands: {} },
        seenTrick: 0,
        difficulty: 'normal',
      }),
    })
    expect(readMatchSave(brokenStorage)).toMatchObject({ status: 'invalid' })

    const invalidJson = createStorage({ [MATCH_SAVE_KEY]: '{' })
    expect(readMatchSave(invalidJson)).toMatchObject({ status: 'invalid' })
  })

  it('reports unavailable storage rather than pretending a save succeeded', () => {
    const storage = {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
    }
    const game = createNewGame(players, () => 0)

    expect(readMatchSave(storage)).toMatchObject({ status: 'unavailable' })
    expect(writeMatchSave({ game, seenTrick: 0, difficulty: 'normal' }, storage))
      .toMatchObject({ status: 'unavailable' })
  })
})
