export type PlayerId = string
export type JokerSide = 'left' | 'right'
export type VirusMovementMode = 'all' | 'one'
export type VirusAbilityId =
  | 'reverse-hierarchy'
  | 'reset-virus'
  | 'expose-virus'
  | 'destroy-own-play'

export interface GameOptions {
  virusMovementMode?: VirusMovementMode
  destroyCardMode?: boolean
  virusAbilitiesEnabled?: boolean
  debugVirusAbility?: VirusAbilityId | null
}

export interface Player {
  id: PlayerId
  name: string
}

export interface NumberCard {
  id: string
  kind: 'number'
  value: number
}

export interface JokerCard {
  id: string
  kind: 'joker'
}

export interface DestroyCard {
  id: string
  kind: 'destroy'
}

export type PlayCard = NumberCard | JokerCard | DestroyCard

export interface VirusCard {
  id: string
  kind: 'virus'
  ownerId: PlayerId
  active: boolean
}

export type HandItem = PlayCard | VirusCard

export interface TrickPlay {
  playerId: PlayerId
  card: PlayCard
  copiedValue?: number
  destroyed?: boolean
}

export interface HandSnapshotItem {
  id: string
  kind: 'virus' | 'card'
  active: boolean
}

export type VirusEvent =
  | { type: 'expose'; playerId: PlayerId; virusId: string; matchingValue: number; fromIndex: number }
  | { type: 'move'; playerId: PlayerId; virusId: string; steps: number; fromIndex: number; toIndex: number; activated: boolean }
  | { type: 'transfer'; fromId: PlayerId; toId: PlayerId; virusId: string; fromIndex: number; toIndex: number }
  | { type: 'reset'; playerId: PlayerId; virusId: string; fromIndex: number; toIndex: number }

export interface TrickOutcome {
  winnerId: PlayerId | null
  highestValue: number | null
  lowestValue: number | null
  hierarchyReversed: boolean
  canceled: boolean
  exposedPlayerIds: PlayerId[]
  canceledPlayerIds: PlayerId[]
  virusEvents: VirusEvent[]
  // Hands (virus ids and number-card slots only) before exposure, movement and transfers.
  handsBefore: Record<PlayerId, HandSnapshotItem[]>
}

export interface LogEntry {
  id: number
  round: number
  trick: number
  kind: 'play' | 'result' | 'virus-expose' | 'virus-move' | 'virus-transfer' | 'virus-reset' | 'ability' | 'round'
  text: string
}

export type GamePhase =
  | 'handoff'
  | 'playing'
  | 'destroy-choice'
  | 'joker-handoff'
  | 'joker-choice'
  | 'round-complete'
  | 'game-over'

export interface GameState {
  players: Player[]
  virusMovementMode: VirusMovementMode
  destroyCardMode: boolean
  virusAbilitiesEnabled: boolean
  debugVirusAbility: VirusAbilityId | null
  roundVirusAbility: VirusAbilityId | null
  hands: Record<PlayerId, HandItem[]>
  jokerSideByPlayer: Record<PlayerId, JokerSide>
  jokerSideLockedByPlayer: Record<PlayerId, boolean>
  drawPile: PlayCard[]
  playedCards: PlayCard[]
  trick: TrickPlay[]
  roundNumber: number
  roundTrickLimit: number
  tricksPlayedThisRound: number
  totalTricksPlayed: number
  trickWins: Record<PlayerId, number>
  quietTrickStreaks: Record<PlayerId, number>
  currentPlayerId: PlayerId
  leaderPlayerId: PlayerId
  phase: GamePhase
  trickStartVirusIds: Array<{ virusId: string; ownerId: PlayerId }>
  trickStartVirusCounts: Record<PlayerId, number>
  trickStartCaptured: boolean
  trickHierarchyReversed: boolean
  abilityUsedPlayerIds: PlayerId[]
  pendingAbilityDestroyPlayerId: PlayerId | null
  pendingJokerPlayIds: string[]
  jokerChooserIndex: number
  lastOutcome: TrickOutcome | null
  lastTrick: TrickPlay[]
  winnerIds: PlayerId[]
  log: LogEntry[]
}
