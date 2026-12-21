import {
  chooseJokerCopy,
  chooseDestroyTarget,
  createNewGame,
  getDestroyTargets,
  getJokerCopyTargets,
  getPlayableCards,
  playCard,
  revealJokerChoice,
  revealTurn,
  setJokerSide,
  startNextRound,
} from '../game/engine.ts'
import type { GameState, LogEntry, Player, PlayerId } from '../game/types.ts'
import type { Bot } from './bots.ts'
import { createRng } from './rng.ts'

export type WinCondition = 'all-viruses' | 'ten-wins' | 'quiet-streak' | 'stalemate' | 'error'

export interface GameResult {
  winnerSeats: number[]
  winCondition: WinCondition
  rounds: number
  tricks: number
  canceledTricks: number
  fullyCanceledTricks: number
  exposures: number
  transfers: number
  resets: number
  jokersPlayed: number
  maxStreakBySeat: number[]
  reachedZeroBySeat: boolean[]
  violations: string[]
  log?: LogEntry[]
}

const SEAT_PLAYERS: Player[] = [1, 2, 3, 4].map((seat) => ({ id: `p${seat}`, name: `Seat ${seat}` }))
const NUMBER_CARD_TOTAL = 32

function checkInvariants(state: GameState): string[] {
  const problems: string[] = []
  const hands = state.players.flatMap((player) => state.hands[player.id])
  const cardIds = [
    ...state.drawPile.map((card) => card.id),
    ...state.playedCards.map((card) => card.id),
    ...state.trick.map((play) => play.card.id),
    ...hands.filter((item) => item.kind !== 'virus').map((item) => item.id),
  ]
  if (cardIds.length !== NUMBER_CARD_TOTAL || new Set(cardIds).size !== NUMBER_CARD_TOTAL) {
    problems.push(`Card conservation broken: ${cardIds.length} cards, ${new Set(cardIds).size} unique.`)
  }
  const virusIds = hands.filter((item) => item.kind === 'virus').map((item) => item.id)
  if (virusIds.length !== 4 || new Set(virusIds).size !== 4) {
    problems.push(`Virus conservation broken: ${virusIds.length} Viruses.`)
  }
  return problems
}

export interface RunOptions {
  seed: number
  maxRounds?: number
  destroyCardMode?: boolean
}

// Plays one full game; bots[i] sits in seat i.
export function runGame(
  bots: Bot[],
  { seed, maxRounds = 100, destroyCardMode = false }: RunOptions,
): GameResult {
  const random = createRng(seed)
  const result: GameResult = {
    winnerSeats: [],
    winCondition: 'stalemate',
    rounds: 1,
    tricks: 0,
    canceledTricks: 0,
    fullyCanceledTricks: 0,
    exposures: 0,
    transfers: 0,
    resets: 0,
    jokersPlayed: 0,
    maxStreakBySeat: [0, 0, 0, 0],
    reachedZeroBySeat: [false, false, false, false],
    violations: [],
  }
  const botFor = (playerId: PlayerId) => bots[SEAT_PLAYERS.findIndex((player) => player.id === playerId)]
  let state = createNewGame(SEAT_PLAYERS, random, { destroyCardMode })
  let seenTricks = 0

  try {
    for (let step = 0; step < 100_000 && state.phase !== 'game-over'; step += 1) {
      const violations = checkInvariants(state)
      if (violations.length > 0) {
        result.violations.push(...violations)
        result.winCondition = 'error'
        return result
      }

      const context = { state, playerId: state.currentPlayerId, random }
      if (state.phase === 'handoff') {
        state = revealTurn(state)
      } else if (state.phase === 'playing') {
        const player = state.currentPlayerId
        const bot = botFor(player)
        const hasJoker = state.hands[player].some((item) => item.kind === 'joker')
        if (hasJoker && !state.jokerSideLockedByPlayer[player]) {
          state = setJokerSide(state, bot.chooseJokerSide({ ...context, state }))
        }
        const legal = getPlayableCards(state, player)
        if (legal.length === 0) {
          result.violations.push(`No legal card for ${player} in round ${state.roundNumber}.`)
          result.winCondition = 'error'
          return result
        }
        const card = bot.chooseCard({ ...context, state }, legal)
        if (card.kind === 'joker') result.jokersPlayed += 1
        state = playCard(state, card.id)
      } else if (state.phase === 'joker-handoff') {
        state = revealJokerChoice(state)
      } else if (state.phase === 'joker-choice') {
        const targets = getJokerCopyTargets(state)
        state = chooseJokerCopy(state, botFor(state.currentPlayerId).chooseJokerCopy(context, targets))
      } else if (state.phase === 'destroy-choice') {
        const targets = getDestroyTargets(state)
        const target = botFor(state.currentPlayerId).chooseDestroyTarget(context, targets)
        state = chooseDestroyTarget(state, target.card.id)
      } else if (state.phase === 'round-complete') {
        if (state.roundNumber >= maxRounds) break
        state = startNextRound(state, random)
        result.rounds = state.roundNumber
      }

      if (state.totalTricksPlayed > seenTricks && state.lastOutcome) {
        seenTricks = state.totalTricksPlayed
        const outcome = state.lastOutcome
        SEAT_PLAYERS.forEach((player, seat) => {
          result.maxStreakBySeat[seat] = Math.max(result.maxStreakBySeat[seat], state.quietTrickStreaks[player.id])
          if (state.hands[player.id].every((item) => item.kind !== 'virus')) result.reachedZeroBySeat[seat] = true
        })
        if (outcome.canceledPlayerIds.length > 0) result.canceledTricks += 1
        if (outcome.canceled) result.fullyCanceledTricks += 1
        for (const event of outcome.virusEvents) {
          if (event.type === 'expose') result.exposures += 1
          if (event.type === 'transfer') result.transfers += 1
          if (event.type === 'reset') result.resets += 1
        }
      }
    }
  } catch (error) {
    result.violations.push(error instanceof Error ? error.message : String(error))
    result.winCondition = 'error'
    return result
  }

  result.tricks = state.totalTricksPlayed
  result.log = state.log
  if (state.phase !== 'game-over') return result

  result.winnerSeats = state.winnerIds.map((id) => SEAT_PLAYERS.findIndex((player) => player.id === id))
  const winner = state.winnerIds[0]
  const viruses = state.hands[winner].filter((item) => item.kind === 'virus').length
  result.winCondition = viruses === 4
    ? 'all-viruses'
    : state.trickWins[winner] >= 10 ? 'ten-wins' : 'quiet-streak'
  return result
}
