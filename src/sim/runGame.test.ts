import { describe, expect, it } from 'vitest'
import { getBot } from './bots.ts'
import { runGame } from './runGame.ts'
import { simulate } from './simulate.ts'
import { DEFAULT_PARAMS, evaluateTrick } from './strategy.ts'
import { makeBot, tune } from './tune.ts'

const lineup = ['random', 'lowest', 'tactician', 'quiet-streak', 'strategist'].map(getBot)

describe('simulation harness', () => {
  it('is deterministic for a given seed', () => {
    expect(runGame(lineup, { seed: 7 })).toEqual(runGame(lineup, { seed: 7 }))
  })

  it('finishes games without invariant violations', () => {
    const summary = simulate({ games: 40, seed: 100, botNames: ['purger', 'quiet-streak', 'strategist', 'random'], maxRounds: 100 })

    expect(summary.violations).toEqual([])
    expect(summary.quietByBot['quiet-streak'].bestStreak).toBeGreaterThanOrEqual(0)
    expect(summary.winConditions.error).toBe(0)
    expect(summary.winsBySeat.reduce((sum, wins) => sum + wins, 0)).toBeGreaterThanOrEqual(
      summary.games - summary.winConditions.stalemate,
    )
  })

  it('runs the optional Destroy card mode without breaking card conservation', () => {
    const result = runGame(['random', 'lowest', 'joker-aware', 'quiet-streak'].map(getBot), {
      seed: 19,
      maxRounds: 2,
      destroyCardMode: true,
    })

    expect(result.violations).toEqual([])
    expect(result.tricks).toBeGreaterThan(0)
    expect(result.log?.some((entry) => entry.text.includes('destroyed'))).toBe(true)
  })

  it('goal bots built with default params match the registered bots', () => {
    const registered = ['collector', 'purger', 'strategist', 'random'].map(getBot)
    const rebuilt = [makeBot('collector', DEFAULT_PARAMS), makeBot('purger', DEFAULT_PARAMS), makeBot('strategist', DEFAULT_PARAMS), getBot('random')]

    expect(runGame(rebuilt, { seed: 11 })).toEqual(runGame(registered, { seed: 11 }))
  })

  it('tuning runs and reports win rates', () => {
    const result = tune({ kind: 'collector', iterations: 1, games: 8, holdoutGames: 8, seed: 3, gauntlet: ['lowest', 'random'] })

    expect(result.holdoutWinRate.best).toBeGreaterThanOrEqual(0)
    expect(Object.keys(result.best)).toEqual(Object.keys(DEFAULT_PARAMS))
  })

  it('reports the first two players of a triple', () => {
    const plays = ['p1', 'p2', 'p3', 'p4'].map((playerId, index) => ({ playerId, value: index < 3 ? 5 : 2 }))

    expect(evaluateTrick(plays).tripleExposed).toEqual(['p1', 'p2'])
  })
})
