import { getBot, goalBot, strategistBot, tacticianBot } from './bots.ts'
import type { Bot } from './bots.ts'
import { createRng } from './rng.ts'
import { runGame } from './runGame.ts'
import { DEFAULT_PARAMS } from './strategy.ts'
import type { GoalParams } from './strategy.ts'

export type TuneKind = 'collector' | 'purger' | 'strategist' | 'tactician'

export interface TuneOptions {
  kind: TuneKind
  iterations: number
  games: number
  holdoutGames: number
  seed: number
  gauntlet: string[]
  onProgress?: (message: string) => void
}

export interface TuneResult {
  kind: TuneKind
  best: GoalParams
  trainWinRate: { default: number; best: number }
  holdoutWinRate: { default: number; best: number }
}

export function makeBot(kind: TuneKind, params: GoalParams, name = kind): Bot {
  if (kind === 'tactician') return tacticianBot(name, params)
  if (kind === 'strategist') return strategistBot(name, params)
  return goalBot(name, () => (kind === 'collector' ? 'collect' : 'purge'), params)
}

// Candidate plus three gauntlet bots, seats rotated every game, shared seeds across candidates.
export function winRate(candidate: Bot, gauntlet: string[], games: number, seed: number): number {
  const opponents = [0, 1, 2].map((index) => {
    const bot = getBot(gauntlet[index % gauntlet.length])
    return { ...bot, name: `${bot.name}#${index}` }
  })
  const lineup = [candidate, ...opponents]
  let wins = 0
  for (let game = 0; game < games; game += 1) {
    const seated = lineup.map((_, seat) => lineup[(seat + game) % 4])
    const result = runGame(seated, { seed: seed + game })
    for (const seat of result.winnerSeats) if (seated[seat] === candidate) wins += 1
  }
  return wins / games
}

const INTEGER_KEYS: Array<keyof GoalParams> = ['samples', 'switchThreshold']

function mutate(params: GoalParams, random: () => number): GoalParams {
  const next = { ...params }
  const keys = Object.keys(next) as Array<keyof GoalParams>
  const count = 1 + Math.floor(random() * 3)
  for (let step = 0; step < count; step += 1) {
    const key = keys[Math.floor(random() * keys.length)]
    if (key === 'switchThreshold') {
      next[key] = Math.min(4, Math.max(1, next[key] + (random() < 0.5 ? -1 : 1)))
    } else if (key === 'samples') {
      next[key] = Math.round(Math.min(64, Math.max(8, next[key] * (0.6 + random() * 0.8))))
    } else {
      next[key] = Math.round(next[key] * (0.5 + random() * 1.0) * 100) / 100
    }
  }
  for (const key of INTEGER_KEYS) next[key] = Math.round(next[key])
  return next
}

// Hill climbing: keep a mutation only if it beats the current best on the training seeds.
export function tune(options: TuneOptions): TuneResult {
  const random = createRng(options.seed)
  const say = options.onProgress ?? (() => {})
  const trainSeed = options.seed * 1000
  const holdoutSeed = options.seed * 1000 + 500_000

  let best = { ...DEFAULT_PARAMS }
  let bestRate = winRate(makeBot(options.kind, best), options.gauntlet, options.games, trainSeed)
  const defaultTrain = bestRate
  say(`default: ${(bestRate * 100).toFixed(1)}%`)

  for (let iteration = 1; iteration <= options.iterations; iteration += 1) {
    const candidate = mutate(best, random)
    const rate = winRate(makeBot(options.kind, candidate), options.gauntlet, options.games, trainSeed)
    const improved = rate > bestRate
    say(`iter ${iteration}: ${(rate * 100).toFixed(1)}%${improved ? '  <- new best' : ''}`)
    if (improved) {
      best = candidate
      bestRate = rate
    }
  }

  const holdout = {
    default: winRate(makeBot(options.kind, DEFAULT_PARAMS), options.gauntlet, options.holdoutGames, holdoutSeed),
    best: winRate(makeBot(options.kind, best), options.gauntlet, options.holdoutGames, holdoutSeed),
  }
  return {
    kind: options.kind,
    best,
    trainWinRate: { default: defaultTrain, best: bestRate },
    holdoutWinRate: holdout,
  }
}
