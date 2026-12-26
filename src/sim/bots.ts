import type { RandomSource } from '../game/engine.ts'
import type { GameState, JokerSide, PlayCard, PlayerId, TrickPlay, VirusCard } from '../game/types.ts'
import { chooseCardForGoal, chooseCardQuietStreak, chooseCardTactical, chooseCopyForGoal, chooseCopyQuietStreak, chooseCopyTactical, DEFAULT_PARAMS } from './strategy.ts'
import type { Goal, GoalParams } from './strategy.ts'

export interface BotContext {
  state: GameState
  playerId: PlayerId
  random: RandomSource
}

export interface Bot {
  name: string
  chooseCard: (context: BotContext, legal: PlayCard[]) => PlayCard
  chooseVirusAbility: (context: BotContext, targets: VirusCard[]) => { use: boolean; targetVirusId?: string }
  chooseJokerSide: (context: BotContext) => JokerSide
  chooseJokerCopy: (context: BotContext, targets: number[]) => number
  chooseDestroyTarget: (context: BotContext, targets: TrickPlay[]) => TrickPlay
}

const JOKER_RANK = 7.5

function pick<T>(items: readonly T[], random: RandomSource): T {
  return items[Math.floor(random() * items.length)]
}

function rank(card: PlayCard): number {
  if (card.kind === 'number') return card.value
  return card.kind === 'joker' ? JOKER_RANK : -1
}

function sortedByRank(cards: PlayCard[]): PlayCard[] {
  return [...cards].sort((left, right) => rank(left) - rank(right))
}

function virusCount(state: GameState, playerId: PlayerId): number {
  return state.hands[playerId].filter((item) => item.kind === 'virus').length
}

const base: Omit<Bot, 'name' | 'chooseCard'> = {
  chooseVirusAbility: ({ state, random }, targets) => {
    if (random() >= 0.5) return { use: false }
    if (state.roundVirusAbility === 'reset-virus' || state.roundVirusAbility === 'expose-virus') {
      if (targets.length === 0) return { use: false }
      return { use: true, targetVirusId: pick(targets, random).id }
    }
    return { use: true }
  },
  chooseJokerSide: () => 'right',
  chooseJokerCopy: ({ random }, targets) => pick(targets, random),
  chooseDestroyTarget: (_context, targets) => {
    const target = [...targets].sort((left, right) => rank(right.card) - rank(left.card))[0]
    if (!target) throw new Error('The Destroy card has no eligible target.')
    return target
  },
}

const random: Bot = {
  ...base,
  name: 'random',
  chooseCard: ({ random: rng }, legal) => pick(legal, rng),
  chooseJokerSide: ({ random: rng }) => (rng() < 0.5 ? 'left' : 'right'),
  chooseDestroyTarget: ({ random: rng }, targets) => pick(targets, rng),
}

const lowest: Bot = {
  ...base,
  name: 'lowest',
  chooseCard: (_context, legal) => sortedByRank(legal)[0],
  chooseJokerCopy: (_context, targets) => Math.min(...targets),
}

const highest: Bot = {
  ...base,
  name: 'highest',
  chooseCard: (_context, legal) => sortedByRank(legal).at(-1) as PlayCard,
  chooseJokerCopy: (_context, targets) => Math.max(...targets),
}

// Chases tricks while virus-free; with Viruses, plays the median card to avoid being the lowest.
const virusAware: Bot = {
  ...base,
  name: 'virus-aware',
  chooseCard: ({ state, playerId }, legal) => {
    const sorted = sortedByRank(legal)
    if (virusCount(state, playerId) === 0) return sorted.at(-1) as PlayCard
    return sorted[Math.floor(sorted.length / 2)]
  },
  chooseJokerCopy: (_context, targets) => Math.max(...targets),
}

// Holds Jokers until it can use them to cancel the leading card of another player.
const jokerAware: Bot = {
  ...base,
  name: 'joker-aware',
  chooseCard: ({ state }, legal) => {
    const numbers = sortedByRank(legal.filter((card) => card.kind === 'number'))
    const joker = legal.find((card) => card.kind === 'joker')
    if (joker && (numbers.length === 0 || state.trick.length >= 2)) return joker
    const destroy = legal.find((card) => card.kind === 'destroy')
    return numbers.at(-1) ?? destroy ?? (joker as PlayCard)
  },
  chooseJokerCopy: ({ state, playerId }, targets) => {
    const others = state.trick
      .filter((play) => play.playerId !== playerId && play.card.kind === 'number')
      .map((play) => (play.card.kind === 'number' ? play.card.value : -1))
      .filter((value) => targets.includes(value))
    return others.length > 0 ? Math.max(...others) : Math.max(...targets)
  },
}

export function goalBot(
  name: string,
  pickGoal: (state: GameState, playerId: PlayerId) => Goal,
  params: GoalParams = DEFAULT_PARAMS,
): Bot {
  return {
    ...base,
    name,
    chooseCard: ({ state, playerId, random: rng }, legal) =>
      chooseCardForGoal(pickGoal(state, playerId), state, playerId, legal, rng, params),
    chooseJokerCopy: ({ state, playerId }, targets) =>
      chooseCopyForGoal(pickGoal(state, playerId), state, playerId, targets, params),
  }
}

// Goal 1: win 10 tricks with no Viruses. Goal 2: collect all four Viruses.
const purger = goalBot('purger', () => 'purge')
const collector = goalBot('collector', () => 'collect')
export function strategistBot(name: string, params: GoalParams = DEFAULT_PARAMS): Bot {
  return goalBot(
    name,
    (state, playerId) => (virusCount(state, playerId) >= params.switchThreshold ? 'collect' : 'purge'),
    params,
  )
}
const strategist = strategistBot('strategist')

export function tacticianBot(name = 'tactician', params: GoalParams = DEFAULT_PARAMS): Bot {
  return {
    ...base,
    name,
    chooseCard: ({ state, playerId, random: rng }, legal) => chooseCardTactical(state, playerId, legal, rng, params),
    chooseJokerCopy: ({ state, playerId }, targets) => chooseCopyTactical(state, playerId, targets, params),
  }
}
const tactician = tacticianBot()

export function quietStreakBot(name = 'quiet-streak', params: GoalParams = DEFAULT_PARAMS): Bot {
  return {
    ...base,
    name,
    chooseCard: ({ state, playerId, random: rng }, legal) => chooseCardQuietStreak(state, playerId, legal, rng, params),
    chooseJokerCopy: ({ state, playerId }, targets) => chooseCopyQuietStreak(state, playerId, targets, params),
  }
}
const quietStreak = quietStreakBot()

export const BOTS: Record<string, Bot> = Object.fromEntries(
  [random, lowest, highest, virusAware, jokerAware, purger, collector, strategist, tactician, quietStreak].map((bot) => [bot.name, bot]),
)

export function getBot(name: string): Bot {
  const bot = BOTS[name]
  if (!bot) throw new Error(`Unknown bot "${name}". Available: ${Object.keys(BOTS).join(', ')}`)
  return bot
}
