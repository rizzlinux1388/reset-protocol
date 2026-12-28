import type { GameState, HandItem, Player, PlayCard, TrickOutcome, TrickPlay, VirusAbilityId, VirusEvent } from './types'
import type { ReplayHistory } from './replay'

export type SaveDifficulty = 'easy' | 'normal' | 'hard'

export interface MatchSave {
  version: 1
  savedAt: number
  game: GameState
  seenTrick: number
  difficulty: SaveDifficulty
  specimenAssignments?: Record<string, string>
  replayHistory?: ReplayHistory
}

export const MATCH_SAVE_KEY = 'reset-protocol-match-v1'

export type SaveReadResult =
  | { status: 'empty' }
  | { status: 'saved'; save: MatchSave }
  | { status: 'invalid'; message: string }
  | { status: 'unavailable'; message: string }

export type SaveWriteResult =
  | { status: 'saved'; save: MatchSave }
  | { status: 'unavailable'; message: string }

type SaveStorage = Pick<Storage, 'getItem' | 'setItem'>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isInteger(value: unknown): value is number {
  return Number.isInteger(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString)
}

function isVirusAbilityId(value: unknown): value is VirusAbilityId {
  return value === 'reverse-hierarchy'
    || value === 'reset-virus'
    || value === 'expose-virus'
    || value === 'destroy-own-play'
}

function isPlayer(value: unknown): value is Player {
  return isRecord(value) && isString(value.id) && isString(value.name)
}

function hasKeysForPlayers(
  value: unknown,
  playerIds: string[],
): value is Record<string, unknown> {
  return isRecord(value)
    && playerIds.every((id) => Object.prototype.hasOwnProperty.call(value, id))
}

function isNumberRecord(value: unknown): value is Record<string, number> {
  return isRecord(value) && Object.values(value).every(isInteger)
}

function isBooleanRecord(value: unknown): value is Record<string, boolean> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'boolean')
}

function isPlayCard(value: unknown): value is PlayCard {
  if (!isRecord(value) || !isString(value.id)) return false
  if (value.kind === 'number') return isInteger(value.value)
  return value.kind === 'joker' || value.kind === 'destroy'
}

function isHandItem(value: unknown): value is HandItem {
  if (!isRecord(value)) return false
  if (value.kind === 'virus') {
    return isString(value.id)
      && isString(value.ownerId)
      && typeof value.active === 'boolean'
  }
  return isPlayCard(value)
}

function isTrickPlay(value: unknown): value is TrickPlay {
  return isRecord(value)
    && isString(value.playerId)
    && isPlayCard(value.card)
    && (value.copiedValue === undefined || isFiniteNumber(value.copiedValue))
    && (value.destroyed === undefined || typeof value.destroyed === 'boolean')
}

function isVirusEvent(value: unknown): value is VirusEvent {
  if (!isRecord(value)) return false
  if (value.type === 'expose') {
    return isString(value.playerId)
      && isString(value.virusId)
      && isInteger(value.matchingValue)
      && isInteger(value.fromIndex)
  }
  if (value.type === 'move') {
    return isString(value.playerId)
      && isString(value.virusId)
      && isInteger(value.steps)
      && isInteger(value.fromIndex)
      && isInteger(value.toIndex)
      && typeof value.activated === 'boolean'
  }
  if (value.type === 'transfer') {
    return isString(value.fromId)
      && isString(value.toId)
      && isString(value.virusId)
      && isInteger(value.fromIndex)
      && isInteger(value.toIndex)
  }
  return value.type === 'reset'
    && isString(value.playerId)
    && isString(value.virusId)
    && isInteger(value.fromIndex)
    && isInteger(value.toIndex)
}

function isTrickOutcome(value: unknown): value is TrickOutcome {
  if (!isRecord(value)) return false
  const isNullableNumber = (item: unknown) => item === null || isFiniteNumber(item)
  const isNullableString = (item: unknown) => item === null || isString(item)
  const handsBefore = value.handsBefore
  return isNullableString(value.winnerId)
    && isNullableNumber(value.highestValue)
    && isNullableNumber(value.lowestValue)
    && typeof value.hierarchyReversed === 'boolean'
    && typeof value.canceled === 'boolean'
    && isStringArray(value.exposedPlayerIds)
    && isStringArray(value.canceledPlayerIds)
    && Array.isArray(value.virusEvents)
    && value.virusEvents.every(isVirusEvent)
    && isRecord(handsBefore)
    && Object.values(handsBefore).every((items) =>
      Array.isArray(items) && items.every((item) =>
        isRecord(item)
        && isString(item.id)
        && (item.kind === 'virus' || item.kind === 'card')
        && typeof item.active === 'boolean',
      ),
    )
}

function isReplayHistory(value: unknown): value is ReplayHistory {
  if (!isRecord(value) || !Array.isArray(value.log) || !Array.isArray(value.frames) || value.frames.length === 0) {
    return false
  }

  const log = value.log
  const frames = value.frames
  let previousLogLength = 0
  for (const frame of frames) {
    if (
      !isRecord(frame)
      || !isRecord(frame.state)
      || !isInteger(frame.logLength)
      || frame.logLength < 0
      || frame.logLength < previousLogLength
      || frame.logLength > log.length
      || !isString(frame.label)
      || !isGameState({ ...frame.state, log: log.slice(0, frame.logLength) })
    ) return false
    previousLogLength = frame.logLength
  }
  return previousLogLength === log.length
}

function isGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false
  const players = value.players
  const hands = value.hands
  const virusMovementMode = value.virusMovementMode
  if (!Array.isArray(players) || players.length === 0 || !players.every(isPlayer)) return false
  const playerIds = players.map((player) => player.id)
  if (new Set(playerIds).size !== playerIds.length) return false
  const validLogKinds = new Set([
    'play',
    'result',
    'virus-expose',
    'virus-move',
    'virus-transfer',
    'virus-reset',
    'ability',
    'round',
  ])
  return (virusMovementMode === 'all' || virusMovementMode === 'one')
    && typeof value.destroyCardMode === 'boolean'
    && typeof value.virusAbilitiesEnabled === 'boolean'
    && (value.debugVirusAbility === null || isVirusAbilityId(value.debugVirusAbility))
    && (value.roundVirusAbility === null || isVirusAbilityId(value.roundVirusAbility))
    && (value.virusAbilitiesEnabled ? value.roundVirusAbility !== null : value.roundVirusAbility === null)
    && hasKeysForPlayers(hands, playerIds)
    && Object.values(hands).every((hand) =>
      Array.isArray(hand) && hand.every(isHandItem),
    )
    && hasKeysForPlayers(value.jokerSideByPlayer, playerIds)
    && Object.values(value.jokerSideByPlayer).every((side) => side === 'left' || side === 'right')
    && hasKeysForPlayers(value.jokerSideLockedByPlayer, playerIds)
    && isBooleanRecord(value.jokerSideLockedByPlayer)
    && Array.isArray(value.drawPile)
    && value.drawPile.every(isPlayCard)
    && Array.isArray(value.playedCards)
    && value.playedCards.every(isPlayCard)
    && Array.isArray(value.trick)
    && value.trick.every(isTrickPlay)
    && isInteger(value.roundNumber)
    && isInteger(value.roundTrickLimit)
    && isInteger(value.tricksPlayedThisRound)
    && isInteger(value.totalTricksPlayed)
    && hasKeysForPlayers(value.trickWins, playerIds)
    && isNumberRecord(value.trickWins)
    && hasKeysForPlayers(value.quietTrickStreaks, playerIds)
    && isNumberRecord(value.quietTrickStreaks)
    && isString(value.currentPlayerId)
    && playerIds.includes(value.currentPlayerId)
    && isString(value.leaderPlayerId)
    && playerIds.includes(value.leaderPlayerId)
    && ['handoff', 'playing', 'destroy-choice', 'joker-handoff', 'joker-choice', 'round-complete', 'game-over'].includes(String(value.phase))
    && Array.isArray(value.trickStartVirusIds)
    && value.trickStartVirusIds.every((item) =>
      isRecord(item) && isString(item.virusId) && isString(item.ownerId),
    )
    && hasKeysForPlayers(value.trickStartVirusCounts, playerIds)
    && isNumberRecord(value.trickStartVirusCounts)
    && typeof value.trickStartCaptured === 'boolean'
    && typeof value.trickHierarchyReversed === 'boolean'
    && isStringArray(value.abilityUsedPlayerIds)
    && value.abilityUsedPlayerIds.every((id) => playerIds.includes(id))
    && (value.pendingAbilityDestroyPlayerId === null
      || (isString(value.pendingAbilityDestroyPlayerId) && playerIds.includes(value.pendingAbilityDestroyPlayerId)))
    && isStringArray(value.pendingJokerPlayIds)
    && isInteger(value.jokerChooserIndex)
    && (value.lastOutcome === null || isTrickOutcome(value.lastOutcome))
    && Array.isArray(value.lastTrick)
    && value.lastTrick.every(isTrickPlay)
    && isStringArray(value.winnerIds)
    && Array.isArray(value.log)
    && value.log.every((entry) =>
      isRecord(entry)
      && isInteger(entry.id)
      && isInteger(entry.round)
      && isInteger(entry.trick)
      && typeof entry.kind === 'string'
      && validLogKinds.has(entry.kind)
      && isString(entry.text),
    )
}

function normalizeGameState(value: unknown): GameState | null {
  if (!isRecord(value)) return null
  const oldOutcome = value.lastOutcome
  const lastOutcome = isRecord(oldOutcome) && typeof oldOutcome.hierarchyReversed !== 'boolean'
    ? { ...oldOutcome, hierarchyReversed: false }
    : oldOutcome
  const game = {
    ...value,
    virusAbilitiesEnabled: value.virusAbilitiesEnabled === undefined ? false : value.virusAbilitiesEnabled,
    debugVirusAbility: value.debugVirusAbility === undefined ? null : value.debugVirusAbility,
    roundVirusAbility: value.roundVirusAbility === undefined ? null : value.roundVirusAbility,
    trickStartCaptured: value.trickStartCaptured !== undefined
      ? value.trickStartCaptured
      : Array.isArray(value.trick) && value.trick.length > 0,
    trickHierarchyReversed: value.trickHierarchyReversed !== undefined
      ? value.trickHierarchyReversed
      : false,
    abilityUsedPlayerIds: value.abilityUsedPlayerIds === undefined ? [] : value.abilityUsedPlayerIds,
    pendingAbilityDestroyPlayerId: value.pendingAbilityDestroyPlayerId === undefined
      ? null
      : value.pendingAbilityDestroyPlayerId,
    lastOutcome,
  }
  return isGameState(game) ? game : null
}

function isMatchSave(value: unknown): value is MatchSave {
  if (!isRecord(value) || value.version !== 1 || !isGameState(value.game)) return false
  if (
    !isInteger(value.seenTrick)
    || value.seenTrick < 0
    || value.seenTrick > value.game.totalTricksPlayed
    || !isFiniteNumber(value.savedAt)
  ) return false
  if (value.difficulty !== 'easy' && value.difficulty !== 'normal' && value.difficulty !== 'hard') {
    return false
  }
  if (value.specimenAssignments !== undefined) {
    if (!isRecord(value.specimenAssignments)) return false
    if (!Object.values(value.specimenAssignments).every(isString)) return false
  }
  if (value.replayHistory !== undefined && !isReplayHistory(value.replayHistory)) return false
  return true
}

function getStorage(storage?: SaveStorage): SaveStorage {
  return storage ?? globalThis.localStorage
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Browser storage is unavailable.'
}

export function readMatchSave(storage?: SaveStorage): SaveReadResult {
  let raw: string | null
  try {
    raw = getStorage(storage).getItem(MATCH_SAVE_KEY)
  } catch (error) {
    return { status: 'unavailable', message: errorMessage(error) }
  }
  if (raw === null) return { status: 'empty' }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { status: 'invalid', message: 'The saved match is not valid JSON.' }
  }
  if (!isRecord(parsed) || parsed.version !== 1) {
    return { status: 'invalid', message: 'The saved match is incomplete or from an unsupported version.' }
  }
  const game = normalizeGameState(parsed.game)
  const migrated = game ? { ...parsed, game } : null
  if (!migrated || !isMatchSave(migrated)) {
    return { status: 'invalid', message: 'The saved match is incomplete or from an unsupported version.' }
  }
  return { status: 'saved', save: migrated }
}

export function writeMatchSave(
  match: Omit<MatchSave, 'version' | 'savedAt'>,
  storage?: SaveStorage,
): SaveWriteResult {
  const save: MatchSave = { ...match, version: 1, savedAt: Date.now() }
  try {
    getStorage(storage).setItem(MATCH_SAVE_KEY, JSON.stringify(save))
    return { status: 'saved', save }
  } catch (error) {
    return { status: 'unavailable', message: errorMessage(error) }
  }
}
