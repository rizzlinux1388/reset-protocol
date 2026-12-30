import type {
  GameOptions,
  GameState,
  HandItem,
  HandSnapshotItem,
  JokerSide,
  LogEntry,
  Player,
  PlayerId,
  PlayCard,
  TrickOutcome,
  TrickPlay,
  VirusAbilityId,
  VirusCard,
  VirusMovementMode,
  VirusEvent,
} from './types'
import { formatVirusEvent, virusEventLogKind } from './virus-log'

export type RandomSource = () => number

const PLAYER_COUNT = 4
const HAND_SIZE = 8
const VIRUS_COUNT = 4
const VIRUS_ABILITIES: VirusAbilityId[] = [
  'reverse-hierarchy',
  'reset-virus',
  'expose-virus',
  'destroy-own-play',
]

function chooseRoundVirusAbility(random: RandomSource): VirusAbilityId {
  const index = Math.floor(Math.max(0, Math.min(0.999999999, random())) * VIRUS_ABILITIES.length)
  return VIRUS_ABILITIES[index]
}

function addLog(
  state: GameState,
  kind: LogEntry['kind'],
  texts: string[],
  trick = state.tricksPlayedThisRound + 1,
): LogEntry[] {
  return [
    ...state.log,
    ...texts.map((text, index) => ({
      id: state.log.length + index,
      round: state.roundNumber,
      trick,
      kind,
      text,
    })),
  ]
}

function playerName(state: GameState, playerId: PlayerId): string {
  return state.players.find((player) => player.id === playerId)?.name ?? playerId
}

export function createNumberDeck(destroyCardMode = false): PlayCard[] {
  const cards: PlayCard[] = []

  for (let value = 0; value <= 7; value += 1) {
    const count = value === 0 ? (destroyCardMode ? 1 : 2) : value
    for (let copy = 1; copy <= count; copy += 1) {
      cards.push({ id: `number-${value}-${copy}`, kind: 'number', value })
    }
  }

  if (destroyCardMode) cards.push({ id: 'destroy-1', kind: 'destroy' })
  cards.push(
    { id: 'joker-1', kind: 'joker' },
    { id: 'joker-2', kind: 'joker' },
  )

  return cards
}

export function shuffleCards<T>(items: readonly T[], random: RandomSource = Math.random): T[] {
  const shuffled = [...items]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const randomIndex = Math.floor(Math.max(0, Math.min(0.999999999, random())) * (index + 1))
    ;[shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]]
  }
  return shuffled
}

function assertFourPlayers(players: readonly Player[]) {
  if (players.length !== PLAYER_COUNT) {
    throw new Error(`This game requires exactly ${PLAYER_COUNT} players.`)
  }
  if (new Set(players.map((player) => player.id)).size !== PLAYER_COUNT) {
    throw new Error('Each player must have a unique ID.')
  }
}

function sortHand(items: readonly HandItem[], jokerSide: JokerSide): HandItem[] {
  const numberCards = items
    .filter((item): item is Extract<HandItem, { kind: 'number' }> => item.kind === 'number')
    .sort((left, right) => left.value - right.value || left.id.localeCompare(right.id))
  const specialCards = items
    .filter((item): item is Extract<PlayCard, { kind: 'joker' | 'destroy' }> =>
      item.kind === 'joker' || item.kind === 'destroy',
    )
    .sort((left, right) => left.id.localeCompare(right.id))
  const viruses = items
    .filter((item): item is VirusCard => item.kind === 'virus')
    .sort((left, right) => left.id.localeCompare(right.id))

  return jokerSide === 'left'
    ? [...specialCards, ...numberCards, ...viruses]
    : [...numberCards, ...specialCards, ...viruses]
}

function countVirusCards(hand: readonly HandItem[]): number {
  return hand.filter((item) => item.kind === 'virus').length
}

function createHands(
  players: readonly Player[],
  viruses: readonly VirusCard[],
  deck: PlayCard[],
  jokerSideByPlayer: Record<PlayerId, JokerSide>,
): { hands: Record<PlayerId, HandItem[]>; drawPile: PlayCard[]; roundTrickLimit: number } {
  const hands: Record<PlayerId, HandItem[]> = {}
  const cardsPerPlayer = players.map((player) => {
    const playerViruses = viruses.filter((virus) => virus.ownerId === player.id)
    if (playerViruses.length > HAND_SIZE) {
      throw new Error(`${player.name} has more Virus cards than fit in a hand.`)
    }
    return HAND_SIZE - playerViruses.length
  })
  const requiredCards = cardsPerPlayer.reduce((sum, count) => sum + count, 0)
  if (requiredCards > deck.length) {
    throw new Error(`Cannot deal ${requiredCards} cards from a ${deck.length}-card deck.`)
  }

  let nextCardIndex = 0
  players.forEach((player, index) => {
    const playerCards = deck.slice(nextCardIndex, nextCardIndex + cardsPerPlayer[index])
    nextCardIndex += cardsPerPlayer[index]
    hands[player.id] = sortHand([
      ...playerCards,
      ...viruses.filter((virus) => virus.ownerId === player.id),
    ], jokerSideByPlayer[player.id])
  })

  return {
    hands,
    drawPile: deck.slice(nextCardIndex),
    roundTrickLimit: Math.min(...cardsPerPlayer),
  }
}

export function createNewGame(
  players: readonly Player[],
  random: RandomSource = Math.random,
  options: GameOptions = {},
): GameState {
  assertFourPlayers(players)

  const destroyCardMode = options.destroyCardMode ?? false
  const numberDeck = shuffleCards(createNumberDeck(destroyCardMode), random)
  const viruses = players.map((player, index): VirusCard => ({
    id: `virus-${index + 1}`,
    kind: 'virus',
    ownerId: player.id,
    active: false,
  }))
  const jokerSideByPlayer: Record<PlayerId, JokerSide> = Object.fromEntries(
    players.map((player): [PlayerId, JokerSide] => [player.id, 'right']),
  )
  const jokerSideLockedByPlayer = Object.fromEntries(
    players.map((player) => [player.id, false]),
  )
  const dealt = createHands(players, viruses, numberDeck, jokerSideByPlayer)
  const trickWins = Object.fromEntries(players.map((player) => [player.id, 0]))
  const quietTrickStreaks = Object.fromEntries(players.map((player) => [player.id, 0]))
  const firstPlayerId = players[0].id
  const debugVirusAbility = options.debugVirusAbility ?? null
  const virusAbilitiesEnabled = options.virusAbilitiesEnabled === true || debugVirusAbility !== null

  return {
    players: [...players],
    virusMovementMode: options.virusMovementMode ?? 'all',
    destroyCardMode,
    virusAbilitiesEnabled,
    debugVirusAbility,
    roundVirusAbility: virusAbilitiesEnabled
      ? debugVirusAbility ?? chooseRoundVirusAbility(random)
      : null,
    hands: dealt.hands,
    jokerSideByPlayer,
    jokerSideLockedByPlayer,
    drawPile: dealt.drawPile,
    playedCards: [],
    trick: [],
    roundNumber: 1,
    roundTrickLimit: dealt.roundTrickLimit,
    tricksPlayedThisRound: 0,
    totalTricksPlayed: 0,
    trickWins,
    quietTrickStreaks,
    currentPlayerId: firstPlayerId,
    leaderPlayerId: firstPlayerId,
    phase: 'handoff',
    trickStartVirusIds: [],
    trickStartVirusCounts: Object.fromEntries(players.map((player) => [player.id, 0])),
    trickStartCaptured: false,
    trickHierarchyReversed: false,
    abilityUsedPlayerIds: [],
    pendingAbilityDestroyPlayerId: null,
    pendingJokerPlayIds: [],
    jokerChooserIndex: 0,
    lastOutcome: null,
    lastTrick: [],
    winnerIds: [],
    log: [{ id: 0, round: 1, trick: 0, kind: 'round', text: 'Round 1 begins.' }],
  }
}

export function getPlayableCards(state: GameState, playerId: PlayerId): PlayCard[] {
  const hand = state.hands[playerId]
  if (!hand) return []

  const virusPositions = hand.flatMap((item, index) =>
    item.kind === 'virus' ? [{ index }] : [],
  )
  const cardsInVirusGaps = new Set<string>()

  for (let index = 0; index < virusPositions.length - 1; index += 1) {
    const leftVirus = virusPositions[index]
    const rightVirus = virusPositions[index + 1]
    for (const item of hand.slice(leftVirus.index + 1, rightVirus.index)) {
      if (item.kind !== 'virus') cardsInVirusGaps.add(item.id)
    }
  }

  const gapCards = hand.filter(
    (item): item is PlayCard => item.kind !== 'virus' && cardsInVirusGaps.has(item.id),
  )
  if (gapCards.length > 0) return gapCards

  const allCards = hand.filter((item): item is PlayCard => item.kind !== 'virus')
  if (virusPositions.length === 0) return allCards

  const lastVirusIndex = virusPositions[virusPositions.length - 1].index
  const rightOfViruses = hand.filter(
    (item, index): item is PlayCard => item.kind !== 'virus' && index > lastVirusIndex,
  )
  // With nothing to the right of the Viruses (e.g. a fresh round) any card may be played.
  return rightOfViruses.length > 0 ? rightOfViruses : allCards
}

function nextPlayerId(players: readonly Player[], playerId: PlayerId): PlayerId {
  const currentIndex = players.findIndex((player) => player.id === playerId)
  if (currentIndex < 0) throw new Error(`Unknown player: ${playerId}`)
  return players[(currentIndex + 1) % players.length].id
}

function snapshotTrickStart(state: GameState): Pick<GameState, 'trickStartVirusIds' | 'trickStartVirusCounts'> {
  const virusIds: Array<{ virusId: string; ownerId: PlayerId }> = []
  const counts: Record<PlayerId, number> = {}

  for (const player of state.players) {
    counts[player.id] = state.hands[player.id].filter((item) => item.kind === 'virus').length
    // Capture the leftmost Active Virus for the trick-start snapshot.
    const hand = state.hands[player.id]
    const exposedRun = hand.findIndex((item) => item.kind !== 'virus')
    const exposed = (exposedRun < 0 ? hand : hand.slice(0, exposedRun)).filter(
      (item): item is VirusCard => item.kind === 'virus' && item.active,
    )
    if (exposed.length > 0) virusIds.push({ virusId: exposed[0].id, ownerId: player.id })
  }

  return { trickStartVirusIds: virusIds, trickStartVirusCounts: counts }
}

export function canUseVirusAbility(state: GameState, playerId: PlayerId): boolean {
  return state.virusAbilitiesEnabled
    && state.phase === 'playing'
    && state.currentPlayerId === playerId
    && state.roundVirusAbility !== null
    && !state.abilityUsedPlayerIds.includes(playerId)
    && !state.trick.some((play) => play.playerId === playerId)
    && state.hands[playerId]?.some((item) => item.kind === 'virus' && item.active) === true
}

export function getVirusAbilityTargets(state: GameState): VirusCard[] {
  if (
    !canUseVirusAbility(state, state.currentPlayerId)
    || (state.roundVirusAbility !== 'reset-virus' && state.roundVirusAbility !== 'expose-virus')
  ) return []
  return state.players
    .filter((player) => player.id !== state.currentPlayerId)
    .flatMap((player) =>
      state.hands[player.id].filter((item): item is VirusCard => item.kind === 'virus'),
    )
}

export function activateVirusAbility(state: GameState, targetVirusId?: string): GameState {
  if (!canUseVirusAbility(state, state.currentPlayerId)) {
    throw new Error('You can only use the round ability on your turn while you have an Active Virus.')
  }
  const ability = state.roundVirusAbility
  if (!ability) throw new Error('There is no Virus ability active this round.')
  const needsTarget = ability === 'reset-virus' || ability === 'expose-virus'
  if (needsTarget && !targetVirusId) throw new Error('Choose an opponent’s Virus for this ability.')
  if (!needsTarget && targetVirusId) throw new Error('This Virus ability does not take a target.')

  const target = targetVirusId
    ? getVirusAbilityTargets(state).find((virus) => virus.id === targetVirusId)
    : undefined
  if (needsTarget && !target) throw new Error('Choose a Virus in another player’s hand.')

  const started = state.trickStartCaptured
    ? state
    : {
        ...state,
        ...snapshotTrickStart(state),
        trickStartCaptured: true,
      }
  const playerId = state.currentPlayerId
  const hand = [...started.hands[playerId]]
  const costIndex = hand.findIndex((item) => item.kind === 'virus' && item.active)
  const costVirus = hand[costIndex]
  if (costIndex < 0 || costVirus?.kind !== 'virus') {
    throw new Error('Using a Virus ability requires an Active Virus.')
  }
  hand[costIndex] = { ...costVirus, active: false }

  let hands = { ...started.hands, [playerId]: hand }
  let trickStartVirusIds = started.trickStartVirusIds.filter(
    (entry) => entry.virusId !== costVirus.id,
  )
  let trickHierarchyReversed = started.trickHierarchyReversed
  let pendingAbilityDestroyPlayerId = started.pendingAbilityDestroyPlayerId
  let effectText: string

  if (ability === 'reverse-hierarchy') {
    trickHierarchyReversed = true
    effectText = 'reversed the trick hierarchy (0 is highest)'
  } else if (ability === 'reset-virus' && target) {
    const targetHand = [...hands[target.ownerId]]
    const targetIndex = targetHand.findIndex((item) => item.id === target.id)
    const [virus] = targetHand.splice(targetIndex, 1)
    if (virus?.kind !== 'virus') throw new Error('The target Virus is no longer in that hand.')
    targetHand.push(virus)
    hands = { ...hands, [target.ownerId]: targetHand }
    trickStartVirusIds = trickStartVirusIds.filter((entry) => entry.virusId !== virus.id)
    effectText = `reset ${playerName(started, target.ownerId)}’s Virus to the right`
  } else if (ability === 'expose-virus' && target) {
    const targetHand = [...hands[target.ownerId]]
    const targetIndex = targetHand.findIndex((item) => item.id === target.id)
    const [virus] = targetHand.splice(targetIndex, 1)
    if (virus?.kind !== 'virus') throw new Error('The target Virus is no longer in that hand.')
    targetHand.unshift({ ...virus, active: true })
    hands = { ...hands, [target.ownerId]: targetHand }
    effectText = `exposed ${playerName(started, target.ownerId)}’s Virus`
  } else {
    pendingAbilityDestroyPlayerId = playerId
    effectText = 'will destroy their own play'
  }

  return {
    ...started,
    hands,
    trickStartVirusIds,
    trickHierarchyReversed,
    abilityUsedPlayerIds: [...started.abilityUsedPlayerIds, playerId],
    pendingAbilityDestroyPlayerId,
    log: addLog(started, 'ability', [
      `${playerName(started, playerId)} used the round ability and spent their leftmost Active Virus; they ${effectText}.`,
    ]),
  }
}

export function revealTurn(state: GameState): GameState {
  if (state.phase !== 'handoff') throw new Error('The next player is not waiting at the handoff screen.')
  return { ...state, phase: 'playing' }
}

export function setJokerSide(state: GameState, side: JokerSide): GameState {
  if (state.phase !== 'playing') throw new Error('Joker position can only be changed during your turn.')
  if (state.jokerSideLockedByPlayer[state.currentPlayerId]) {
    throw new Error('Joker position is locked after your first card of the round.')
  }
  const hand = state.hands[state.currentPlayerId]
  const items = hand.filter((item) => item.kind !== 'virus')
  const viruses = hand.filter((item): item is VirusCard => item.kind === 'virus')
  const numbers = items.filter((item): item is Extract<HandItem, { kind: 'number' }> => item.kind === 'number')
  const sortedNumbers = numbers.sort((left, right) => left.value - right.value || left.id.localeCompare(right.id))
  const sortedSpecials = items
    .filter((item): item is Extract<PlayCard, { kind: 'joker' | 'destroy' }> =>
      item.kind === 'joker' || item.kind === 'destroy',
    )
    .sort((left, right) => left.id.localeCompare(right.id))
  const nextHand = side === 'left'
    ? [...sortedSpecials, ...sortedNumbers, ...viruses]
    : [...sortedNumbers, ...sortedSpecials, ...viruses]

  return {
    ...state,
    hands: { ...state.hands, [state.currentPlayerId]: nextHand },
    jokerSideByPlayer: { ...state.jokerSideByPlayer, [state.currentPlayerId]: side },
  }
}

export function playCard(state: GameState, cardId: string): GameState {
  if (state.phase !== 'playing') throw new Error('A card can only be played during a player turn.')
  if (state.trick.some((play) => play.playerId === state.currentPlayerId)) {
    throw new Error('This player has already played in the current trick.')
  }

  const legalCards = getPlayableCards(state, state.currentPlayerId)
  const card = legalCards.find((candidate) => candidate.id === cardId)
  if (!card) throw new Error('That card cannot be played now.')

  const hand = state.hands[state.currentPlayerId]
  const cardIndex = hand.findIndex((item) => item.id === cardId)
  const nextHand = [...hand]
  nextHand.splice(cardIndex, 1)

  const trickStart = !state.trickStartCaptured ? {
    ...snapshotTrickStart(state),
    trickStartCaptured: true,
  } : {
    trickStartVirusIds: state.trickStartVirusIds,
    trickStartVirusCounts: state.trickStartVirusCounts,
    trickStartCaptured: true,
  }
  const destroyedByAbility = state.pendingAbilityDestroyPlayerId === state.currentPlayerId
  const nextState: GameState = {
    ...state,
    hands: { ...state.hands, [state.currentPlayerId]: nextHand },
    jokerSideLockedByPlayer: { ...state.jokerSideLockedByPlayer, [state.currentPlayerId]: true },
    trick: [...state.trick, { playerId: state.currentPlayerId, card, ...(destroyedByAbility ? { destroyed: true } : {}) }],
    pendingAbilityDestroyPlayerId: null,
    log: addLog(state, 'play', [
      `${playerName(state, state.currentPlayerId)} played ${
        card.kind === 'number' ? card.value : card.kind === 'joker' ? 'a Joker' : 'the Destroy card'
      }.`,
    ]),
    ...trickStart,
  }

  if (nextState.trick.length < PLAYER_COUNT) {
    return {
      ...nextState,
      currentPlayerId: nextPlayerId(nextState.players, nextState.currentPlayerId),
      phase: 'handoff',
    }
  }

  const destroyPlay = nextState.trick.find((play) => !play.destroyed && play.card.kind === 'destroy')
  if (destroyPlay && getDestroyTargetsFor(nextState, destroyPlay.playerId).length > 0) {
    return {
      ...nextState,
      currentPlayerId: destroyPlay.playerId,
      phase: 'destroy-choice',
    }
  }

  return resolveJokersOrTrick(nextState)
}

function getDestroyTargetsFor(state: GameState, destroyerId: PlayerId): TrickPlay[] {
  return state.trick.filter((play) =>
    play.playerId !== destroyerId
    && !play.destroyed
    && (play.card.kind === 'number' || play.card.kind === 'joker'),
  )
}

export function getDestroyTargets(state: GameState): TrickPlay[] {
  if (state.phase !== 'destroy-choice') return []
  const destroyer = state.trick.find((play) => !play.destroyed && play.card.kind === 'destroy')
  return destroyer ? getDestroyTargetsFor(state, destroyer.playerId) : []
}

export function chooseDestroyTarget(state: GameState, targetCardId: string): GameState {
  if (state.phase !== 'destroy-choice') {
    throw new Error('A card can only be destroyed after all four cards are played.')
  }
  const destroyPlay = state.trick.find((play) => play.card.kind === 'destroy')
  if (!destroyPlay) throw new Error('There is no Destroy card waiting to choose a target.')
  const target = getDestroyTargets(state).find((play) => play.card.id === targetCardId)
  if (!target) throw new Error('Choose an opponent’s number card or Joker from this trick.')

  const targetName = target.card.kind === 'number' ? String(target.card.value) : 'Joker'
  return resolveJokersOrTrick({
    ...state,
    trick: state.trick.map((play) =>
      play.card.id === target.card.id ? { ...play, destroyed: true } : play,
    ),
    log: addLog(state, 'play', [
      `${playerName(state, destroyPlay.playerId)} destroyed ${playerName(state, target.playerId)}’s ${targetName} before resolution.`,
    ]),
  })
}

function resolveJokersOrTrick(state: GameState): GameState {
  const activePlays = state.trick.filter((play) => !play.destroyed)
  const jokerPlays = activePlays.filter((play) => play.card.kind === 'joker')
  if (jokerPlays.length === 2) {
    return resolveCompletedTrick({ ...state, log: addLog(state, 'play', ['The two Jokers cancel each other out.']) })
  }

  const hasCopyTargets = activePlays.some((play) => play.card.kind === 'number')
  if (jokerPlays.length === 1 && hasCopyTargets) {
    const pendingJokerPlayIds = jokerPlays.map((play) => play.card.id)
    return {
      ...state,
      pendingJokerPlayIds,
      jokerChooserIndex: 0,
      currentPlayerId: activePlays.find(
        (play) => play.card.id === pendingJokerPlayIds[0],
      )?.playerId ?? state.currentPlayerId,
      phase: 'joker-handoff',
    }
  }

  return resolveCompletedTrick(state)
}

export function revealJokerChoice(state: GameState): GameState {
  if (state.phase !== 'joker-handoff') {
    throw new Error('No Joker player is waiting to choose a copied value.')
  }
  return { ...state, phase: 'joker-choice' }
}

export function getJokerCopyTargets(state: GameState): number[] {
  if (state.phase !== 'joker-choice') return []
  return [...new Set(
    state.trick.flatMap((play) =>
      !play.destroyed && play.card.kind === 'number' ? [play.card.value] : [],
    ),
  )].sort((left, right) => left - right)
}

export function chooseJokerCopy(state: GameState, value: number): GameState {
  if (state.phase !== 'joker-choice') throw new Error('A Joker value can only be chosen after the handoff.')
  if (!getJokerCopyTargets(state).includes(value)) {
    throw new Error('A Joker must copy a value represented by a number card in this trick.')
  }

  const jokerPlayId = state.pendingJokerPlayIds[state.jokerChooserIndex]
  if (!jokerPlayId) throw new Error('There is no Joker waiting for a copied value.')
  const trick = state.trick.map((play) =>
    play.card.id === jokerPlayId ? { ...play, copiedValue: value } : play,
  )
  const nextChooserIndex = state.jokerChooserIndex + 1
  const jokerPlayer = state.trick.find((play) => play.card.id === jokerPlayId)
  const jokerLog = addLog(state, 'play', [
    `${playerName(state, jokerPlayer?.playerId ?? state.currentPlayerId)}'s Joker copies ${value}.`,
  ])

  if (nextChooserIndex < state.pendingJokerPlayIds.length) {
    const nextJokerPlay = trick.find(
      (play) => play.card.id === state.pendingJokerPlayIds[nextChooserIndex],
    )
    return {
      ...state,
      trick,
      log: jokerLog,
      jokerChooserIndex: nextChooserIndex,
      currentPlayerId: nextJokerPlay?.playerId ?? state.currentPlayerId,
      phase: 'joker-handoff',
    }
  }

  return resolveCompletedTrick({
    ...state,
    trick,
    log: jokerLog,
    jokerChooserIndex: nextChooserIndex,
  })
}

function getPlayValue(play: TrickPlay): number | null {
  if (play.destroyed || play.card.kind === 'destroy') return null
  if (play.card.kind === 'number') return play.card.value
  return play.copiedValue ?? null
}

function exposeDormantVirus(
  hands: Record<PlayerId, HandItem[]>,
  playerId: PlayerId,
): { virusId: string; fromIndex: number } | null {
  const hand = hands[playerId]
  const dormantIndex = hand.findIndex(
    (item) => item.kind === 'virus' && !item.active,
  )
  if (dormantIndex < 0) return null

  const nextHand = [...hand]
  const virus = nextHand[dormantIndex]
  if (virus.kind !== 'virus') return null
  nextHand.splice(dormantIndex, 1)
  hands[playerId] = [{ ...virus, active: true }, ...nextHand]
  return { virusId: virus.id, fromIndex: dormantIndex }
}

function moveVirusesLeft(
  hands: Record<PlayerId, HandItem[]>,
  playerId: PlayerId,
  distance: number,
  mode: VirusMovementMode,
): Array<{ virusId: string; fromIndex: number; toIndex: number; activated: boolean }> {
  const hand = [...hands[playerId]]
  const firstVirusPosition = hand.findIndex((item) => item.kind === 'virus')
  if (firstVirusPosition < 0 || distance <= 0) return []

  let firstGroupEnd = firstVirusPosition
  while (hand[firstGroupEnd]?.kind === 'virus') firstGroupEnd += 1
  const firstGroup = hand
    .slice(firstVirusPosition, firstGroupEnd)
    .filter((item): item is VirusCard => item.kind === 'virus')
  const movingViruses = mode === 'all' ? firstGroup : firstGroup.slice(0, 1)
  const movingVirusIds = new Set(movingViruses.map((virus) => virus.id))
  const movedDistance = Math.min(distance, firstVirusPosition)
  if (movedDistance === 0) return []

  const startingPositions = new Map(movingViruses.map((virus) => [
    virus.id,
    hand.findIndex((item) => item.id === virus.id),
  ]))
  const activeBefore = new Map(movingViruses.map((virus) => [virus.id, virus.active]))
  const handWithoutMovingViruses = hand.filter((item) => !movingVirusIds.has(item.id))
  const newPosition = firstVirusPosition - movedDistance
  handWithoutMovingViruses.splice(newPosition, 0, ...movingViruses)
  const movedHand = handWithoutMovingViruses.map((item, index) =>
    item.kind === 'virus' && index === 0 && startingPositions.get(item.id) !== 0
      ? { ...item, active: true }
      : item,
  )

  hands[playerId] = movedHand
  return movingViruses.flatMap((virus) => {
    const fromIndex = startingPositions.get(virus.id)
    const toIndex = movedHand.findIndex((item) => item.id === virus.id)
    const movedVirus = movedHand[toIndex]
    if (fromIndex === undefined || fromIndex === toIndex || movedVirus?.kind !== 'virus') return []
    return [{
      virusId: virus.id,
      fromIndex,
      toIndex,
      activated: !activeBefore.get(virus.id) && movedVirus.active,
    }]
  })
}

function moveVirusToRight(
  hands: Record<PlayerId, HandItem[]>,
  ownerId: PlayerId,
  virusId: string,
): { fromIndex: number; toIndex: number } | null {
  const hand = [...hands[ownerId]]
  const index = hand.findIndex((item) => item.id === virusId)
  if (index < 0) return null
  const [virus] = hand.splice(index, 1)
  if (virus.kind !== 'virus') return null
  const toIndex = hand.length
  hand.push(virus)
  hands[ownerId] = hand
  return { fromIndex: index, toIndex }
}

function transferVirus(
  hands: Record<PlayerId, HandItem[]>,
  fromPlayerId: PlayerId,
  toPlayerId: PlayerId,
  virusId: string,
): { fromIndex: number; toIndex: number } | null {
  const fromHand = [...hands[fromPlayerId]]
  const index = fromHand.findIndex((item) => item.id === virusId)
  if (index < 0) return null
  const [virus] = fromHand.splice(index, 1)
  if (virus.kind !== 'virus') return null

  const toIndex = hands[toPlayerId].length
  hands[fromPlayerId] = fromHand
  hands[toPlayerId] = [
    ...hands[toPlayerId],
    { ...virus, ownerId: toPlayerId, active: true },
  ]
  return { fromIndex: index, toIndex }
}

function getVirusCounts(players: readonly Player[], hands: Record<PlayerId, HandItem[]>): Record<PlayerId, number> {
  return Object.fromEntries(
    players.map((player) => [player.id, countVirusCards(hands[player.id])]),
  )
}

function resolveCompletedTrick(state: GameState): GameState {
  const hands: Record<PlayerId, HandItem[]> = Object.fromEntries(
    state.players.map((player) => [player.id, [...state.hands[player.id]]]),
  )
  const handsBefore: Record<PlayerId, HandSnapshotItem[]> = Object.fromEntries(
    state.players.map((player) => [
      player.id,
      state.hands[player.id].map((item): HandSnapshotItem => ({
        id: item.id,
        kind: item.kind === 'virus' ? 'virus' : 'card',
        active: item.kind === 'virus' && item.active,
      })),
    ]),
  )
  const virusEvents: VirusEvent[] = []
  const groups = new Map<number, TrickPlay[]>()

  for (const play of state.trick) {
    const value = getPlayValue(play)
    if (value === null) continue
    groups.set(value, [...(groups.get(value) ?? []), play])
  }

  const exposedPlayerIds: PlayerId[] = []
  for (const [value, group] of groups) {
    if (group.length < 3) continue
    for (const play of group.slice(0, 2)) {
      if (exposedPlayerIds.includes(play.playerId)) continue
      const exposed = exposeDormantVirus(hands, play.playerId)
      if (exposed) {
        exposedPlayerIds.push(play.playerId)
        virusEvents.push({
          type: 'expose',
          playerId: play.playerId,
          virusId: exposed.virusId,
          matchingValue: value,
          fromIndex: exposed.fromIndex,
        })
      }
    }
  }

  const duplicateGroups = [...groups.values()].filter((group) => group.length >= 2)
  const fourOfAKind = [...groups.values()].some((group) => group.length === PLAYER_COUNT)
  const validPlays = [...groups.entries()]
    .filter(([, group]) => group.length === 1)
    .map(([value, [play]]) => ({ value, play }))
  const fullyCanceled = duplicateGroups.length >= 2
    || fourOfAKind
    || validPlays.length === 0

  let winnerId: PlayerId | null = null
  let highestValue: number | null = null
  let lowestValue: number | null = null
  let lowestPlayerId: PlayerId | null = null
  if (!fullyCanceled) {
    const highest = validPlays.reduce((best, candidate) =>
      state.trickHierarchyReversed
        ? candidate.value < best.value ? candidate : best
        : candidate.value > best.value ? candidate : best,
    )
    const lowest = validPlays.reduce((best, candidate) =>
      state.trickHierarchyReversed
        ? candidate.value > best.value ? candidate : best
        : candidate.value < best.value ? candidate : best,
    )
    winnerId = highest.play.playerId
    highestValue = highest.value
    lowestValue = lowest.value
    lowestPlayerId = lowest.play.playerId
  }

  if (!fullyCanceled && winnerId !== null && highestValue !== null && lowestValue !== null) {
    const spreadValues = validPlays.length === 1
      ? [0, validPlays[0].value]
      : [
          ...validPlays.map(({ value }) => value),
          ...[...groups.entries()]
            .filter(([, group]) => group.length === 3)
            .map(([value]) => value),
        ]
    const steps = Math.max(...spreadValues) - Math.min(...spreadValues)
    for (const movement of moveVirusesLeft(hands, winnerId, steps, state.virusMovementMode)) {
      virusEvents.push({ type: 'move', playerId: winnerId, steps, ...movement })
    }

    const exposedViruses = state.players.flatMap((player) => {
      const hand = hands[player.id]
      const exposedEnd = hand.findIndex((item) => item.kind !== 'virus')
      const exposed = (exposedEnd < 0 ? hand : hand.slice(0, exposedEnd))
        .filter((item): item is VirusCard => item.kind === 'virus')
      const eligible = state.virusMovementMode === 'all' ? exposed : exposed.slice(0, 1)
      return eligible.map((virus) => ({ ownerId: player.id, virusId: virus.id }))
    })
    for (const exposedVirus of exposedViruses) {
      const { ownerId, virusId } = exposedVirus
      if (!lowestPlayerId) continue
      if (ownerId === lowestPlayerId) {
        const reset = moveVirusToRight(hands, ownerId, virusId)
        if (reset) {
          virusEvents.push({
            type: 'reset',
            playerId: ownerId,
            virusId,
            ...reset,
          })
        }
      } else {
        const transfer = transferVirus(hands, ownerId, lowestPlayerId, virusId)
        if (transfer) {
          virusEvents.push({
            type: 'transfer',
            fromId: ownerId,
            toId: lowestPlayerId,
            virusId,
            ...transfer,
          })
        }
      }
    }
  }

  const nextTrickWins = { ...state.trickWins }
  if (winnerId) nextTrickWins[winnerId] += 1

  const virusCountsBefore = state.trickStartVirusCounts
  const virusCountsAfter = getVirusCounts(state.players, hands)
  const nextQuietStreaks = Object.fromEntries(state.players.map((player) => {
    const id = player.id
    const receivedVirus = virusEvents.some(
      (event) => event.type === 'transfer' && event.toId === id,
    )
    const quiet = virusCountsBefore[id] === 0
      && virusCountsAfter[id] === 0
      && winnerId !== id
      && !receivedVirus
    return [id, quiet ? state.quietTrickStreaks[id] + 1 : 0]
  }))

  const totalTricksPlayed = state.totalTricksPlayed + 1
  const tricksPlayedThisRound = state.tricksPlayedThisRound + 1
  const outcome: TrickOutcome = {
    winnerId,
    highestValue,
    lowestValue,
    hierarchyReversed: state.trickHierarchyReversed,
    canceled: fullyCanceled,
    exposedPlayerIds,
    canceledPlayerIds: state.trick
      .filter((play) => {
        if (play.destroyed || play.card.kind === 'destroy') return false
        const value = getPlayValue(play)
        return fullyCanceled || value === null || (groups.get(value)?.length ?? 0) >= 2
      })
      .map((play) => play.playerId),
    virusEvents,
    handsBefore,
  }
  const trickNumber = state.tricksPlayedThisRound + 1
  const name = (id: PlayerId) => playerName(state, id)
  const resultLog = addLog(
    state,
    'result',
    [
      fullyCanceled
        ? 'Trick canceled — no winner.'
        : `${name(winnerId ?? '')} wins the trick (high ${highestValue}, low ${lowestValue}${state.trickHierarchyReversed ? ', reversed' : ''}).`,
    ],
    trickNumber,
  )
  const log = virusEvents.reduce(
    (entries, event) => addLog(
      { ...state, log: entries },
      virusEventLogKind(event),
      [formatVirusEvent(event, state.players)],
      trickNumber,
    ),
    resultLog,
  )
  const nextLeaderId = winnerId ?? nextPlayerId(state.players, state.leaderPlayerId)
  const lastTrick = state.trick.map((play) => ({ ...play }))
  const nextState: GameState = {
    ...state,
    hands,
    trick: [],
    playedCards: [...state.playedCards, ...state.trick.map((play) => play.card)],
    trickWins: nextTrickWins,
    quietTrickStreaks: nextQuietStreaks,
    totalTricksPlayed,
    tricksPlayedThisRound,
    leaderPlayerId: nextLeaderId,
    currentPlayerId: nextLeaderId,
    phase: 'handoff',
    trickStartVirusIds: [],
    trickStartVirusCounts: Object.fromEntries(state.players.map((player) => [player.id, 0])),
    trickStartCaptured: false,
    trickHierarchyReversed: false,
    abilityUsedPlayerIds: [],
    pendingAbilityDestroyPlayerId: null,
    pendingJokerPlayIds: [],
    jokerChooserIndex: 0,
    lastOutcome: outcome,
    lastTrick,
    log,
  }

  const winnerIds = getWinners(nextState)
  if (winnerIds.length > 0) {
    return { ...nextState, winnerIds, phase: 'game-over' }
  }
  if (tricksPlayedThisRound >= state.roundTrickLimit) {
    return { ...nextState, phase: 'round-complete' }
  }
  return nextState
}

function getWinners(state: GameState): PlayerId[] {
  const counts = getVirusCounts(state.players, state.hands)
  const allVirusWinner = state.players.find((player) =>
    counts[player.id] === VIRUS_COUNT
    && state.hands[player.id].every((item) => item.kind !== 'virus' || item.active),
  )
  if (allVirusWinner) return [allVirusWinner.id]

  const winners = state.players
    .filter((player) =>
      (state.trickWins[player.id] >= 10 && counts[player.id] === 0)
      || (state.quietTrickStreaks[player.id] >= 10 && counts[player.id] === 0),
    )
    .map((player) => player.id)
  return winners
}

export function startNextRound(state: GameState, random: RandomSource = Math.random): GameState {
  if (state.phase !== 'round-complete') {
    throw new Error('The next round can only start after the current round ends.')
  }

  const virusCards = state.players.flatMap((player) =>
    state.hands[player.id].filter((item): item is VirusCard => item.kind === 'virus'),
  )
  const cardsInHands = state.players.flatMap((player) =>
    state.hands[player.id].filter((item): item is PlayCard => item.kind !== 'virus'),
  )
  const cardsToShuffle = [
    ...state.drawPile,
    ...state.playedCards,
    ...cardsInHands,
  ]
  if (cardsToShuffle.length !== createNumberDeck(state.destroyCardMode).length) {
    throw new Error(`Expected ${createNumberDeck(state.destroyCardMode).length} cards between rounds, found ${cardsToShuffle.length}.`)
  }

  const dealt = createHands(
    state.players,
    virusCards,
    shuffleCards(cardsToShuffle, random),
    state.jokerSideByPlayer,
  )
  return {
    ...state,
    hands: dealt.hands,
    roundVirusAbility: state.virusAbilitiesEnabled
      ? state.debugVirusAbility ?? chooseRoundVirusAbility(random)
      : null,
    jokerSideLockedByPlayer: Object.fromEntries(
      state.players.map((player) => [player.id, false]),
    ),
    drawPile: dealt.drawPile,
    playedCards: [],
    trick: [],
    roundNumber: state.roundNumber + 1,
    roundTrickLimit: dealt.roundTrickLimit,
    tricksPlayedThisRound: 0,
    currentPlayerId: state.leaderPlayerId,
    phase: 'handoff',
    trickStartVirusIds: [],
    trickStartVirusCounts: Object.fromEntries(state.players.map((player) => [player.id, 0])),
    trickStartCaptured: false,
    trickHierarchyReversed: false,
    abilityUsedPlayerIds: [],
    pendingAbilityDestroyPlayerId: null,
    pendingJokerPlayIds: [],
    jokerChooserIndex: 0,
    lastOutcome: null,
    lastTrick: [],
    winnerIds: [],
    log: addLog(
      { ...state, roundNumber: state.roundNumber + 1 },
      'round',
      [`Round ${state.roundNumber + 1} begins.`],
      0,
    ),
  }
}

export function setDebugVirusAbility(
  state: GameState,
  ability: VirusAbilityId | null,
): GameState {
  if (state.phase !== 'round-complete') {
    throw new Error('The debug ability can only be changed between rounds.')
  }
  return {
    ...state,
    debugVirusAbility: ability,
    virusAbilitiesEnabled: state.virusAbilitiesEnabled || ability !== null,
  }
}

