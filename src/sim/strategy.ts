import { createNumberDeck } from '../game/engine.ts'
import type { RandomSource } from '../game/engine.ts'
import type { GameState, PlayCard, PlayerId } from '../game/types.ts'

export type Goal = 'collect' | 'purge'

export interface TrickValue {
  playerId: PlayerId
  value: number | null
}

export interface TrickEvaluation {
  canceled: boolean
  winnerId: PlayerId | null
  lowestId: PlayerId | null
  spread: number
  tripleExposed: PlayerId[]
}

// Mirrors the engine's trick resolution using only values.
export function evaluateTrick(plays: TrickValue[]): TrickEvaluation {
  const groups = new Map<number, TrickValue[]>()
  for (const play of plays) {
    if (play.value === null) continue
    groups.set(play.value, [...(groups.get(play.value) ?? []), play])
  }
  // A triple exposes the Viruses of the first two players who played the matching value.
  const tripleExposed = [...groups.values()]
    .filter((group) => group.length === 3)
    .flatMap((group) => group.slice(0, 2).map((play) => play.playerId))
  const singles = [...groups.entries()].filter(([, group]) => group.length === 1)
  const duplicateGroups = [...groups.values()].filter((group) => group.length >= 2)
  const quad = [...groups.values()].some((group) => group.length === plays.length)
  if (duplicateGroups.length >= 2 || quad || singles.length === 0) {
    return { canceled: true, winnerId: null, lowestId: null, spread: 0, tripleExposed }
  }
  const sorted = singles.sort(([left], [right]) => left - right)
  const [lowValue, [lowPlay]] = sorted[0]
  const [highValue, [highPlay]] = sorted[sorted.length - 1]
  return { canceled: false, winnerId: highPlay.playerId, lowestId: lowPlay.playerId, spread: highValue - lowValue, tripleExposed }
}

export interface GoalContext {
  me: PlayerId
  myViruses: number
  myDormant: number
  exposedVirusCounts: Record<PlayerId, number>
}

export function goalContext(state: GameState, me: PlayerId): GoalContext {
  const exposedVirusCounts = Object.fromEntries(state.players.map((player) => {
    const hand = state.hands[player.id]
    const exposedEnd = hand.findIndex((item) => item.kind !== 'virus')
    const exposed = (exposedEnd < 0 ? hand : hand.slice(0, exposedEnd))
      .filter((item) => item.kind === 'virus').length
    return [player.id, state.virusMovementMode === 'all' ? exposed : Math.min(exposed, 1)]
  }))
  return {
    me,
    myViruses: state.hands[me].filter((item) => item.kind === 'virus').length,
    myDormant: state.hands[me].filter((item) => item.kind === 'virus' && !item.active).length,
    exposedVirusCounts,
  }
}

export interface GoalParams {
  collectReceive: number
  collectWinBase: number
  collectWinSpread: number
  collectLowestBonus: number
  collectCompleteBonus: number
  collectActivateBonus: number
  purgeWinCarrying: number
  purgeWinSpread: number
  purgeWinClean: number
  purgeShed: number
  purgeReceive: number
  hideWinPenalty: number
  hideReceivePenalty: number
  hideStreakScale: number
  hideCancelBonus: number
  hoardPenalty: number
  tripleOpponent: number
  tripleSelf: number
  defendPenalty: number
  jokerPenalty: number
  samples: number
  switchThreshold: number
}

export const DEFAULT_PARAMS: GoalParams = {
  collectReceive: 10,
  collectWinBase: 3,
  collectWinSpread: 1,
  collectLowestBonus: 0.5,
  collectCompleteBonus: 30,
  collectActivateBonus: 6,
  purgeWinCarrying: 2,
  purgeWinSpread: 0.8,
  purgeWinClean: 5,
  purgeShed: 10,
  purgeReceive: 8,
  hideWinPenalty: 10,
  hideReceivePenalty: 10,
  hideStreakScale: 0.3,
  hideCancelBonus: 2,
  hoardPenalty: 2,
  tripleOpponent: 4,
  tripleSelf: 1,
  defendPenalty: 60,
  jokerPenalty: 0.3,
  samples: 24,
  switchThreshold: 2,
}

export function scoreOutcome(
  goal: Goal,
  context: GoalContext,
  outcome: TrickEvaluation,
  params: GoalParams = DEFAULT_PARAMS,
): number {
  const { me, myViruses, myDormant, exposedVirusCounts } = context
  if (outcome.canceled) return 0
  const wins = outcome.winnerId === me
  const lowest = outcome.lowestId === me
  const received = lowest
    ? Object.entries(exposedVirusCounts)
      .filter(([owner]) => owner !== me)
      .reduce((count, [, exposed]) => count + exposed, 0)
    : 0
  const shed = lowest ? 0 : exposedVirusCounts[me]

  if (goal === 'collect') {
    // The collecting win needs all four Viruses Active, so a held Dormant Virus must be moved left or regained.
    const completes = myViruses + received === 4 && myDormant === 0 ? params.collectCompleteBonus : 0
    const activates = wins && myDormant > 0 && myViruses + received >= 3 ? params.collectActivateBonus : 0
    const loses = wins && myViruses > 0 && activates === 0 ? params.collectWinBase + outcome.spread * params.collectWinSpread : 0
    return received * params.collectReceive + completes + activates - loses + (lowest ? params.collectLowestBonus : 0)
  }
  const progress = wins
    ? (myViruses > 0 ? params.purgeWinCarrying + outcome.spread * params.purgeWinSpread : params.purgeWinClean)
    : 0
  return progress + shed * params.purgeShed - received * params.purgeReceive
}

export function unseenCards(state: GameState, playerId: PlayerId): PlayCard[] {
  const known = new Set<string>([
    ...state.hands[playerId].map((item) => item.id),
    ...state.playedCards.map((card) => card.id),
    ...state.trick.map((play) => play.card.id),
  ])
  return createNumberDeck(state.destroyCardMode).filter((card) => !known.has(card.id))
}

function cardValue(card: PlayCard): number | null {
  return card.kind === 'number' ? card.value : null
}

function trickValues(state: GameState): TrickValue[] {
  return state.trick.map((play) => ({
    playerId: play.playerId,
    value: play.destroyed
      ? null
      : play.card.kind === 'number' ? play.card.value : (play.copiedValue ?? null),
  }))
}

type PlayScorer = (plays: TrickValue[]) => number

function bestCopyScore(scorer: PlayScorer, plays: TrickValue[], jokerIndex: number): number {
  const options = [...new Set(plays.flatMap((play, index) =>
    index !== jokerIndex && play.value !== null ? [play.value] : [],
  ))]
  if (options.length === 0) return scorer(plays)
  return Math.max(...options.map((value) =>
    scorer(plays.map((play, index) => (index === jokerIndex ? { ...play, value } : play))),
  ))
}

function chooseCardWith(
  scorer: PlayScorer,
  state: GameState,
  playerId: PlayerId,
  legal: PlayCard[],
  random: RandomSource,
  params: GoalParams,
): PlayCard {
  const samples = params.samples
  const pool = unseenCards(state, playerId)
  const waiting = state.players.length - state.trick.length - 1
  const waitingIds = state.players
    .map((player) => player.id)
    .filter((id) => id !== playerId && !state.trick.some((play) => play.playerId === id))
  const existing = trickValues(state)

  let best: PlayCard = legal[0]
  let bestScore = -Infinity
  for (const card of legal) {
    let total = 0
    for (let sample = 0; sample < samples; sample += 1) {
      const drawn = [...pool]
      const others: TrickValue[] = waitingIds.slice(0, waiting).map((id) => {
        const index = Math.floor(random() * drawn.length)
        const [picked] = drawn.splice(index, 1)
        return { playerId: id, value: picked ? cardValue(picked) : null }
      })
      const plays = [...existing, { playerId, value: cardValue(card) }, ...others]
      total += card.kind === 'joker' ? bestCopyScore(scorer, plays, existing.length) : scorer(plays)
    }
    const score = total / samples - (card.kind === 'joker' ? params.jokerPenalty : 0) + random() * 1e-6
    if (score > bestScore) {
      best = card
      bestScore = score
    }
  }
  return best
}

function chooseCopyWith(scorer: PlayScorer, state: GameState, playerId: PlayerId, targets: number[]): number {
  const base = trickValues(state)
  let best = targets[0]
  let bestScore = -Infinity
  for (const value of targets) {
    const score = scorer(base.map((play) => (play.playerId === playerId ? { ...play, value } : play)))
    if (score > bestScore) {
      best = value
      bestScore = score
    }
  }
  return best
}

function goalScorer(goal: Goal, state: GameState, playerId: PlayerId, params: GoalParams): PlayScorer {
  const context = goalContext(state, playerId)
  return (plays) => scoreOutcome(goal, context, evaluateTrick(plays), params)
}

export function chooseCardForGoal(
  goal: Goal,
  state: GameState,
  playerId: PlayerId,
  legal: PlayCard[],
  random: RandomSource,
  params: GoalParams = DEFAULT_PARAMS,
): PlayCard {
  return chooseCardWith(goalScorer(goal, state, playerId, params), state, playerId, legal, random, params)
}

export function chooseCopyForGoal(goal: Goal, state: GameState, playerId: PlayerId, targets: number[], params: GoalParams = DEFAULT_PARAMS): number {
  return chooseCopyWith(goalScorer(goal, state, playerId, params), state, playerId, targets)
}

interface SeatInfo {
  viruses: number
  dormant: number
}

// The tactician scores a trick like the collector (or the purger once it holds no Viruses),
// then adjusts for card hoarding, triples and blocking an opponent's winning grab.
function tacticalScorer(state: GameState, playerId: PlayerId, params: GoalParams): PlayScorer {
  const context = goalContext(state, playerId)
  const seats = new Map<PlayerId, SeatInfo>(state.players.map((player) => {
    const viruses = state.hands[player.id].filter((item) => item.kind === 'virus')
    return [player.id, { viruses: viruses.length, dormant: viruses.filter((item) => !item.active).length }]
  }))
  const goal: Goal = context.myViruses === 0 ? 'purge' : 'collect'
  const opponentsExposed = Object.entries(context.exposedVirusCounts)
    .filter(([owner]) => owner !== playerId)
    .reduce((count, [, exposed]) => count + exposed, 0)

  return (plays) => {
    const outcome = evaluateTrick(plays)
    const myValue = plays.find((play) => play.playerId === playerId)?.value ?? null
    let score = scoreOutcome(goal, context, outcome, params)

    for (const exposed of outcome.tripleExposed) {
      if ((seats.get(exposed)?.dormant ?? 0) === 0) continue
      score += exposed === playerId ? -params.tripleSelf : params.tripleOpponent
    }
    if (myValue !== null && myValue <= 1 && opponentsExposed === 0) score -= params.hoardPenalty

    const taker = outcome.lowestId
    if (taker && taker !== playerId) {
      const seat = seats.get(taker)
      const incoming = Object.entries(context.exposedVirusCounts)
        .filter(([owner]) => owner !== taker)
        .reduce((count, [, exposed]) => count + exposed, 0)
      if (seat && seat.dormant === 0 && seat.viruses + incoming === 4) score -= params.defendPenalty
    }
    return score
  }
}

export function chooseCardTactical(
  state: GameState,
  playerId: PlayerId,
  legal: PlayCard[],
  random: RandomSource,
  params: GoalParams = DEFAULT_PARAMS,
): PlayCard {
  return chooseCardWith(tacticalScorer(state, playerId, params), state, playerId, legal, random, params)
}

export function chooseCopyTactical(
  state: GameState,
  playerId: PlayerId,
  targets: number[],
  params: GoalParams = DEFAULT_PARAMS,
): number {
  return chooseCopyWith(tacticalScorer(state, playerId, params), state, playerId, targets)
}

// Shed Viruses first; with none left, avoid winning or receiving a Virus so the streak keeps growing.
function quietStreakScorer(state: GameState, playerId: PlayerId, params: GoalParams): PlayScorer {
  const context = goalContext(state, playerId)
  const streak = state.quietTrickStreaks[playerId] ?? 0
  const weight = 1 + streak * params.hideStreakScale
  const others = Object.entries(context.exposedVirusCounts)
    .filter(([owner]) => owner !== playerId)
    .reduce((count, [, exposed]) => count + exposed, 0)

  return (plays) => {
    const outcome = evaluateTrick(plays)
    if (context.myViruses > 0) return scoreOutcome('purge', context, outcome, params)
    const myValue = plays.find((play) => play.playerId === playerId)?.value ?? null
    let score = 0
    if (outcome.winnerId === playerId) score -= params.hideWinPenalty * weight
    if (outcome.lowestId === playerId && others > 0) score -= params.hideReceivePenalty * weight
    if (myValue !== null && plays.filter((play) => play.value === myValue).length > 1) score += params.hideCancelBonus
    return score
  }
}

export function chooseCardQuietStreak(
  state: GameState,
  playerId: PlayerId,
  legal: PlayCard[],
  random: RandomSource,
  params: GoalParams = DEFAULT_PARAMS,
): PlayCard {
  return chooseCardWith(quietStreakScorer(state, playerId, params), state, playerId, legal, random, params)
}

export function chooseCopyQuietStreak(
  state: GameState,
  playerId: PlayerId,
  targets: number[],
  params: GoalParams = DEFAULT_PARAMS,
): number {
  return chooseCopyWith(quietStreakScorer(state, playerId, params), state, playerId, targets)
}
