import { describe, expect, it } from 'vitest'
import {
  createNewGame,
  createNumberDeck,
  chooseDestroyTarget,
  getDestroyTargets,
  getJokerCopyTargets,
  getPlayableCards,
  playCard,
  revealJokerChoice,
  revealTurn,
  chooseJokerCopy,
  canUseVirusAbility,
  getVirusAbilityTargets,
  setJokerSide,
  startNextRound,
  setDebugVirusAbility,
  activateVirusAbility,
} from './engine'
import type { GameState, HandItem, Player, PlayCard, VirusAbilityId, VirusCard, VirusMovementMode } from './types'

const players: Player[] = [
  { id: 'p1', name: 'Player 1' },
  { id: 'p2', name: 'Player 2' },
  { id: 'p3', name: 'Player 3' },
  { id: 'p4', name: 'Player 4' },
]

type RequestedCard = number | 'joker' | 'destroy'

function stateWithCards(requestedCards: RequestedCard[], destroyCardMode = false): GameState {
  const initial = createNewGame(players, () => 0, { destroyCardMode })
  const availableCards = [
    ...initial.drawPile,
    ...players.flatMap((player) =>
      initial.hands[player.id].filter((item): item is PlayCard => item.kind !== 'virus'),
    ),
  ]
  const pickedCards = requestedCards.map((requested) => {
    const index = availableCards.findIndex((card) =>
      requested === 'joker'
        ? card.kind === 'joker'
        : requested === 'destroy'
          ? card.kind === 'destroy'
        : card.kind === 'number' && card.value === requested,
    )
    if (index < 0) throw new Error(`No card available for ${requested}.`)
    return availableCards.splice(index, 1)[0]
  })

  const hands = Object.fromEntries(players.map((player, index) => {
    const virus = initial.hands[player.id].find(
      (item): item is VirusCard => item.kind === 'virus',
    )
    const card = pickedCards[index]
    if (!virus || !card) throw new Error('Expected a card and Virus for each player.')
    return [player.id, [card, virus] satisfies HandItem[]]
  }))

  return {
    ...initial,
    hands,
    drawPile: availableCards,
    playedCards: [],
    trick: [],
    roundTrickLimit: 1,
    tricksPlayedThisRound: 0,
    currentPlayerId: players[0].id,
    leaderPlayerId: players[0].id,
    phase: 'handoff',
    trickStartVirusIds: [],
    trickStartVirusCounts: Object.fromEntries(players.map((player) => [player.id, 0])),
    pendingJokerPlayIds: [],
    jokerChooserIndex: 0,
    lastOutcome: null,
    lastTrick: [],
    winnerIds: [],
  }
}

function stateWithTwoVirusesForP4(mode: VirusMovementMode): GameState {
  const state = stateWithCards([0, 1, 2, 7])
  const p1Virus = state.hands.p1.find((item): item is VirusCard => item.kind === 'virus')
  const p4Virus = state.hands.p4.find((item): item is VirusCard => item.kind === 'virus')
  const p4Card = state.hands.p4.find((item): item is PlayCard => item.kind !== 'virus')
  const extraCards = state.drawPile.slice(0, 2)
  if (!p1Virus || !p4Virus || !p4Card || extraCards.length !== 2) {
    throw new Error('Expected Player 4 to have a card, two Viruses, and extra cards.')
  }

  return {
    ...state,
    virusMovementMode: mode,
    drawPile: state.drawPile.slice(2),
    hands: {
      ...state.hands,
      p1: state.hands.p1.filter((item) => item.id !== p1Virus.id),
      p4: [
        p4Card,
        ...extraCards,
        { ...p4Virus, active: false },
        { ...p1Virus, ownerId: 'p4', active: false },
      ],
    },
  }
}

function playFourCards(state: GameState): GameState {
  let next = state
  for (let index = 0; index < players.length; index += 1) {
    next = revealTurn(next)
    const card = getPlayableCards(next, next.currentPlayerId)[0]
    if (!card) throw new Error('Expected a playable card.')
    next = playCard(next, card.id)
  }
  return next
}

function virusCounts(state: GameState): Record<string, number> {
  return Object.fromEntries(players.map((player) => [
    player.id,
    state.hands[player.id].filter((item) => item.kind === 'virus').length,
  ]))
}

function stateWithVirusAbility(ability: VirusAbilityId, cards: RequestedCard[] = [0, 1, 2, 3]): GameState {
  const state = stateWithCards(cards)
  const p1Virus = state.hands.p1.find((item): item is VirusCard => item.kind === 'virus')
  if (!p1Virus) throw new Error('Expected Player 1 to have a Virus.')
  return {
    ...state,
    virusAbilitiesEnabled: true,
    roundVirusAbility: ability,
    phase: 'playing',
    currentPlayerId: 'p1',
    hands: {
      ...state.hands,
      p1: state.hands.p1.map((item) =>
        item.id === p1Virus.id ? { ...p1Virus, active: true } : item,
      ),
    },
  }
}

function finishCurrentTrick(state: GameState): GameState {
  let next = state
  const startingTotal = state.totalTricksPlayed
  while (next.totalTricksPlayed === startingTotal) {
    if (next.phase === 'handoff') next = revealTurn(next)
    const card = getPlayableCards(next, next.currentPlayerId)[0]
    if (!card) throw new Error('Expected a legal card.')
    next = playCard(next, card.id)
  }
  return next
}

describe('four-player deck and dealing', () => {
  it('creates the 32-card suitless deck and deals seven cards plus one Dormant Virus each', () => {
    const deck = createNumberDeck()
    const state = createNewGame(players, () => 0)

    expect(deck).toHaveLength(32)
    expect(deck.filter((card) => card.kind === 'joker')).toHaveLength(2)
    expect(
      Object.fromEntries(
        Array.from({ length: 8 }, (_, value) => [
          value,
          deck.filter((card) => card.kind === 'number' && card.value === value).length,
        ]),
      ),
    ).toEqual({ 0: 2, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7 })
    expect(state.drawPile).toHaveLength(4)
    expect(state.roundTrickLimit).toBe(7)
    expect(state.virusMovementMode).toBe('all')
    expect(state.destroyCardMode).toBe(false)
    expect(state.virusAbilitiesEnabled).toBe(false)
    expect(state.roundVirusAbility).toBeNull()
    for (const player of players) {
      expect(state.hands[player.id]).toHaveLength(8)
      expect(state.hands[player.id].filter((item) => item.kind === 'virus')).toHaveLength(1)
      expect(state.hands[player.id].filter((item) => item.kind === 'virus')[0]).toMatchObject({
        active: false,
        ownerId: player.id,
      })
    }
  })

  it('accepts the one-Virus movement mode as a game option', () => {
    const state = createNewGame(players, () => 0, { virusMovementMode: 'one' })

    expect(state.virusMovementMode).toBe('one')
  })

  it('selects one shared ability per round only when Virus Abilities mode is enabled', () => {
    const disabled = createNewGame(players, () => 0)
    const enabled = createNewGame(players, () => 0, { virusAbilitiesEnabled: true })
    const nextRound = startNextRound({ ...enabled, phase: 'round-complete' }, () => 0.75)

    expect(disabled.roundVirusAbility).toBeNull()
    expect(enabled.virusAbilitiesEnabled).toBe(true)
    expect(enabled.roundVirusAbility).toBe('reverse-hierarchy')
    expect(nextRound.roundVirusAbility).toBe('destroy-own-play')
  })

  it('uses the selected debug ability for the current and following rounds', () => {
    const selected = createNewGame(players, () => 0.75, {
      debugVirusAbility: 'expose-virus',
    })

    expect(selected.virusAbilitiesEnabled).toBe(true)
    expect(selected.debugVirusAbility).toBe('expose-virus')
    expect(selected.roundVirusAbility).toBe('expose-virus')

    const betweenRounds = setDebugVirusAbility(
      { ...selected, phase: 'round-complete' },
      'reset-virus',
    )
    expect(startNextRound(betweenRounds, () => 0).roundVirusAbility).toBe('reset-virus')

    const randomNextRound = setDebugVirusAbility(betweenRounds, null)
    expect(startNextRound(randomNextRound, () => 0.75).roundVirusAbility).toBe('destroy-own-play')
  })

  it('only allows changing the debug ability between rounds', () => {
    const state = createNewGame(players, () => 0)

    expect(() => setDebugVirusAbility(state, 'reverse-hierarchy'))
      .toThrow('The debug ability can only be changed between rounds.')
  })

  it('replaces one zero with a Destroy card when the optional mode is enabled', () => {
    const deck = createNumberDeck(true)
    const state = createNewGame(players, () => 0, { destroyCardMode: true })

    expect(deck).toHaveLength(32)
    expect(deck.filter((card) => card.kind === 'number' && card.value === 0)).toHaveLength(1)
    expect(deck.filter((card) => card.kind === 'destroy')).toHaveLength(1)
    expect(deck.filter((card) => card.kind === 'joker')).toHaveLength(2)
    expect(state.destroyCardMode).toBe(true)
    expect(state.drawPile.length + Object.values(state.hands).flat().filter((item) => item.kind !== 'virus').length)
      .toBe(32)
  })

  it('deals eight total cards after a round using each player’s current Virus count', () => {
    const initial = createNewGame(players, () => 0)
    const viruses = players.flatMap((player) =>
      initial.hands[player.id].filter((item): item is VirusCard => item.kind === 'virus'),
    )
    const playedCard = initial.drawPile[0]
    const roundComplete: GameState = {
      ...initial,
      hands: {
        p1: initial.hands.p1.filter((item) => item.kind !== 'virus'),
        p2: [
          ...initial.hands.p2.filter((item) => item.kind !== 'virus'),
          ...viruses.slice(0, 2).map((virus) => ({ ...virus, ownerId: 'p2' })),
        ],
        p3: [
          ...initial.hands.p3.filter((item) => item.kind !== 'virus'),
          { ...viruses[2], ownerId: 'p3' },
        ],
        p4: [
          ...initial.hands.p4.filter((item) => item.kind !== 'virus'),
          { ...viruses[3], ownerId: 'p4' },
        ],
      },
      drawPile: initial.drawPile.slice(1),
      playedCards: [playedCard],
      phase: 'round-complete',
    }
    const state = startNextRound(roundComplete, () => 0)

    expect(state.roundNumber).toBe(2)
    expect(state.drawPile).toHaveLength(4)
    expect(state.roundTrickLimit).toBe(6)
    expect(Object.values(state.hands).every((hand) => hand.length === 8)).toBe(true)
    expect(virusCounts(state)).toEqual({ p1: 0, p2: 2, p3: 1, p4: 1 })
    expect(state.playedCards).toHaveLength(0)
  })
})

function exposeViruses(hand: HandItem[]): HandItem[] {
  const viruses = hand.filter((item) => item.kind === 'virus').map((item) => ({ ...item, active: true }))
  return [...viruses, ...hand.filter((item) => item.kind !== 'virus')]
}

describe('trick resolution', () => {
  it('lets the Destroy card remove an opponent Joker before trick and Joker resolution', () => {
    let state = playFourCards(stateWithCards([7, 'destroy', 'joker', 2], true))
    const jokerTarget = getDestroyTargets(state).find((play) => play.card.kind === 'joker')
    if (!jokerTarget) throw new Error('Expected the Destroy card to have an opposing Joker target.')

    expect(state.phase).toBe('destroy-choice')
    expect(getDestroyTargets(state).map((play) => play.playerId)).toEqual(['p1', 'p3', 'p4'])
    expect(() => chooseDestroyTarget(state, 'destroy-1')).toThrow('Choose an opponent')

    state = chooseDestroyTarget(state, jokerTarget.card.id)

    expect(state.phase).toBe('round-complete')
    expect(state.lastOutcome).toMatchObject({
      winnerId: 'p1',
      highestValue: 7,
      lowestValue: 2,
      canceled: false,
      canceledPlayerIds: [],
    })
    expect(state.lastTrick.find((play) => play.card.id === jokerTarget.card.id)?.destroyed).toBe(true)
    expect(state.playedCards).toHaveLength(4)

    const nextRound = startNextRound(state, () => 0)
    expect(nextRound.destroyCardMode).toBe(true)
    expect([
      ...nextRound.drawPile,
      ...Object.values(nextRound.hands).flat().filter((item): item is PlayCard => item.kind !== 'virus'),
    ].filter((card) => card.kind === 'destroy')).toHaveLength(1)
  })

  it('does not expose a triple when the Destroy card removes one matching play', () => {
    let state = playFourCards(stateWithCards([4, 'destroy', 4, 4], true))
    const target = getDestroyTargets(state).find((play) => play.playerId === 'p1')
    if (!target) throw new Error('Expected the Destroy card to have a target.')
    state = chooseDestroyTarget(state, target.card.id)

    expect(state.lastOutcome).toMatchObject({
      canceled: true,
      exposedPlayerIds: [],
    })
    expect(state.lastTrick.find((play) => play.card.id === target.card.id)?.destroyed).toBe(true)
  })

  it('cancels a pair and lets remaining unique values decide the trick', () => {
    const state = playFourCards(stateWithCards([4, 4, 6, 2]))

    expect(state.lastOutcome).toMatchObject({
      winnerId: 'p3',
      highestValue: 6,
      lowestValue: 2,
      canceled: false,
    })
  })

  it('cancels two Jokers without copy choices and lets the remaining numbers decide', () => {
    const state = playFourCards(stateWithCards([2, 'joker', 6, 'joker']))

    expect(state.phase).toBe('round-complete')
    expect(state.lastOutcome).toMatchObject({
      winnerId: 'p3',
      highestValue: 6,
      lowestValue: 2,
      canceled: false,
      canceledPlayerIds: ['p2', 'p4'],
    })
    expect(state.lastTrick.filter((play) => play.card.kind === 'joker').every(
      (play) => play.copiedValue === undefined,
    )).toBe(true)
    expect(state.log.some((entry) => entry.text === 'The two Jokers cancel each other out.')).toBe(true)
  })

  it('cancels the whole trick when the remaining numbers also form a pair', () => {
    const state = playFourCards(stateWithCards([4, 'joker', 4, 'joker']))

    expect(state.lastOutcome).toMatchObject({
      winnerId: null,
      canceled: true,
    })
    expect(state.lastOutcome?.canceledPlayerIds).toEqual(['p1', 'p2', 'p3', 'p4'])
  })

  it('cancels a trick with two duplicated ranks', () => {
    const state = playFourCards(stateWithCards([2, 2, 6, 6]))

    expect(state.lastOutcome).toMatchObject({
      winnerId: null,
      highestValue: null,
      lowestValue: null,
      canceled: true,
    })
  })

  it('cancels four equal values while preserving the triple exposure effect', () => {
    const state = playFourCards(stateWithCards([4, 4, 4, 4]))

    expect(state.lastOutcome).toMatchObject({
      winnerId: null,
      canceled: true,
      exposedPlayerIds: ['p1', 'p2'],
    })
    expect(state.lastOutcome?.virusEvents.map((event) => event.type)).toEqual(['expose', 'expose'])
    expect(state.leaderPlayerId).toBe('p2')
  })

  it('transfers newly exposed Viruses from the first two players when a triple is played', () => {
    const state = playFourCards(stateWithCards([4, 4, 4, 7]))

    expect(state.lastOutcome).toMatchObject({
      winnerId: 'p4',
      exposedPlayerIds: ['p1', 'p2'],
    })
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'transfer',
      fromId: 'p1',
      toId: 'p4',
    }))
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'transfer',
      fromId: 'p2',
      toId: 'p4',
    }))
    const p4Reset = state.lastOutcome?.virusEvents.find(
      (event) => event.type === 'reset' && event.playerId === 'p4',
    )
    expect(p4Reset).toBeDefined()
    if (p4Reset?.type === 'reset') {
      expect(state.hands.p4.find((item) => item.id === p4Reset.virusId)).toMatchObject({ active: false })
    }
  })

  it('records canceled players, virus events and log lines for the trick', () => {
    const state = playFourCards(stateWithCards([4, 4, 4, 7]))

    expect(state.lastOutcome?.canceledPlayerIds).toEqual(['p1', 'p2', 'p3'])
    expect(state.lastOutcome?.virusEvents).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'expose', playerId: 'p1', matchingValue: 4 }),
    ]))
    expect(state.lastOutcome?.handsBefore.p1.some((item) => item.kind === 'virus')).toBe(true)
    expect(state.log.some((entry) => entry.text.includes('exposed'))).toBe(true)
  })

  it('lets the Joker player copy a rank and trigger the triple effect', () => {
    let state = playFourCards(stateWithCards([4, 4, 'joker', 6]))
    expect(state.phase).toBe('joker-handoff')
    state = revealJokerChoice(state)
    state = chooseJokerCopy(state, 4)

    expect(state.lastOutcome).toMatchObject({
      winnerId: 'p4',
      exposedPlayerIds: ['p1', 'p2'],
    })
  })

  it('transfers newly exposed Viruses after moving the winner Virus', () => {
    let state = stateWithCards([6, 3, 3, 'joker'])
    const p1Card = state.hands.p1.find((item): item is PlayCard => item.kind !== 'virus')
    const p1Virus = state.hands.p1.find((item): item is VirusCard => item.kind === 'virus')
    const p2Card = state.hands.p2.find((item): item is PlayCard => item.kind !== 'virus')
    const p2Virus = state.hands.p2.find((item): item is VirusCard => item.kind === 'virus')
    const p3Card = state.hands.p3.find((item): item is PlayCard => item.kind !== 'virus')
    const p3Virus = state.hands.p3.find((item): item is VirusCard => item.kind === 'virus')
    const p4Card = state.hands.p4.find((item): item is PlayCard => item.kind !== 'virus')
    const p4Virus = state.hands.p4.find((item): item is VirusCard => item.kind === 'virus')
    const extraCards = state.drawPile.slice(0, 6)
    if (!p1Card || !p1Virus || !p2Card || !p2Virus || !p3Card || !p3Virus || !p4Card || !p4Virus || extraCards.length !== 6) {
      throw new Error('Expected each player to have a card and Virus, plus extra cards.')
    }

    state = {
      ...state,
      drawPile: state.drawPile.slice(6),
      hands: {
        ...state.hands,
        p1: [p1Card, ...extraCards.slice(0, 3), p1Virus],
        p2: [p2Card, ...extraCards.slice(3, 6), p2Virus],
        p3: [{ ...p3Virus, active: true }, p3Card],
        p4: [{ ...p4Virus, active: true }, p4Card],
      },
    }
    state = playFourCards(state)
    expect(state.phase).toBe('joker-handoff')
    state = revealJokerChoice(state)
    state = chooseJokerCopy(state, 3)

    expect(state.lastOutcome).toMatchObject({
      winnerId: 'p1',
      highestValue: 6,
      lowestValue: 6,
      exposedPlayerIds: ['p2'],
    })
    expect(state.lastOutcome?.virusEvents.map((event) => event.type)).toEqual([
      'expose',
      'move',
      'reset',
      'transfer',
      'transfer',
      'transfer',
    ])
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'move',
      playerId: 'p1',
      steps: 6,
      fromIndex: 3,
      toIndex: 0,
      activated: true,
    }))
    expect(state.hands.p1.find((item) => item.id === p1Virus.id)).toMatchObject({ active: true })
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'transfer',
      fromId: 'p2',
      toId: 'p1',
    }))
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'transfer',
      fromId: 'p3',
      toId: 'p1',
    }))
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'transfer',
      fromId: 'p4',
      toId: 'p1',
    }))
  })

  it.each([
    { mode: 'one', expectedTransfers: ['virus-2'] },
    { mode: 'all', expectedTransfers: ['virus-2', 'virus-1'] },
  ] as const)('transfers exposed Viruses per owner in $mode mode', ({ mode, expectedTransfers }) => {
    let state = stateWithCards([0, 1, 2, 3])
    const p1Virus = state.hands.p1.find((item): item is VirusCard => item.kind === 'virus')
    const p2Virus = state.hands.p2.find((item): item is VirusCard => item.kind === 'virus')
    const p4Card = state.hands.p4.find((item): item is PlayCard => item.kind !== 'virus')
    const p4Virus = state.hands.p4.find((item): item is VirusCard => item.kind === 'virus')
    const extraCards = state.drawPile.slice(0, 3)
    if (!p1Virus || !p2Virus || !p4Card || !p4Virus || extraCards.length !== 3) {
      throw new Error('Expected Virus cards, a Player 4 card, and extra cards.')
    }

    state = {
      ...state,
      virusMovementMode: mode,
      drawPile: state.drawPile.slice(3),
      hands: {
        ...state.hands,
        p1: state.hands.p1.filter((item) => item.id !== p1Virus.id),
        p2: [
          { ...p2Virus, active: true },
          { ...p1Virus, ownerId: 'p2', active: false },
          ...state.hands.p2.filter((item) => item.id !== p2Virus.id),
        ],
        p4: [p4Card, ...extraCards, p4Virus],
      },
    }
    state = playFourCards(state)

    const transfers = state.lastOutcome?.virusEvents
      .filter((event) => event.type === 'transfer')
      .filter((event) => event.fromId === 'p2')
      .map((event) => event.virusId)
    expect(transfers).toEqual(expectedTransfers)
    expect(state.hands.p2.some((item) => item.id === p1Virus.id)).toBe(mode === 'one')
  })

  it('transfers triple-exposed Viruses and resets the low player’s exposed Virus', () => {
    let state = playFourCards(stateWithCards([7, 7, 2, 'joker']))
    expect(state.phase).toBe('joker-handoff')
    state = revealJokerChoice(state)
    state = chooseJokerCopy(state, 7)

    expect(state.lastOutcome).toMatchObject({
      winnerId: 'p3',
      highestValue: 2,
      lowestValue: 2,
      exposedPlayerIds: ['p1', 'p2'],
    })
    const p3Reset = state.lastOutcome?.virusEvents.find(
      (event) => event.type === 'reset' && event.playerId === 'p3',
    )
    expect(p3Reset).toBeDefined()
    if (p3Reset?.type === 'reset') {
      expect(state.hands.p3.find((item) => item.id === p3Reset.virusId)).toMatchObject({ active: false })
    }
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'transfer',
      fromId: 'p1',
      toId: 'p3',
    }))
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'transfer',
      fromId: 'p2',
      toId: 'p3',
    }))
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'reset',
      playerId: 'p3',
    }))
    expect(state.log).toContainEqual(expect.objectContaining({
      kind: 'virus-expose',
      text: expect.stringContaining('third matching 7'),
    }))
    expect(state.log.some((entry) => entry.kind === 'virus-move' && entry.text.includes('Player 3'))).toBe(false)
  })

  it('transfers exposed Viruses per owner to the lowest valid player', () => {
    let state = stateWithCards([0, 1, 2, 3])
    state = {
      ...state,
      hands: Object.fromEntries(players.map((player) => [
        player.id,
        exposeViruses(state.hands[player.id]),
      ])),
    }
    state = playFourCards(state)

    expect(virusCounts(state)).toEqual({ p1: 4, p2: 0, p3: 0, p4: 0 })
    expect(state.winnerIds).toEqual(['p1'])
    expect(state.phase).toBe('game-over')
    expect(state.log.some((entry) => entry.kind === 'virus-transfer' && entry.text.includes('transferred to Player 1'))).toBe(true)
    expect(state.log.some((entry) => entry.kind === 'virus-reset' && entry.text.includes('reset to the far right'))).toBe(true)
  })

  it('moves a winner’s Virus left by the valid-value difference', () => {
    let state = stateWithCards([0, 1, 2, 7])
    const extraCards = state.drawPile.slice(0, 3)
    const p4Card = state.hands.p4.find((item): item is PlayCard => item.kind !== 'virus')
    const p4Virus = state.hands.p4.find((item): item is VirusCard => item.kind === 'virus')
    if (!p4Card || !p4Virus) throw new Error('Expected Player 4 to have a card and Virus.')
    state = {
      ...state,
      drawPile: state.drawPile.slice(3),
      hands: {
        ...state.hands,
        p4: [p4Card, ...extraCards, p4Virus],
      },
    }
    state = playFourCards(state)

    expect(state.lastOutcome?.winnerId).toBe('p4')
    expect(state.hands.p1.find((item) => item.id === p4Virus.id)).toMatchObject({ kind: 'virus', active: true })
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'move',
      playerId: 'p4',
      virusId: 'virus-4',
      steps: 7,
      fromIndex: 3,
      toIndex: 0,
      activated: true,
    }))
    expect(state.log).toContainEqual(expect.objectContaining({
      kind: 'virus-move',
      text: expect.stringContaining('moved left 3 slots'),
    }))
  })

  it('moves all Viruses in the leftmost run together in All mode', () => {
    const state = playFourCards(stateWithTwoVirusesForP4('all'))
    const movedViruses = state.lastOutcome?.virusEvents.filter((event) => event.type === 'move') ?? []

    expect(movedViruses).toMatchObject([
      { virusId: 'virus-4', fromIndex: 2, toIndex: 0, activated: true },
      { virusId: 'virus-1', fromIndex: 3, toIndex: 1, activated: false },
    ])
    expect(state.lastOutcome?.virusEvents
      .filter((event) => event.type === 'transfer' && event.fromId === 'p4')
      .map((event) => event.virusId)).toEqual(['virus-4', 'virus-1'])
    expect(state.hands.p1.filter((item) => item.kind === 'virus')).toHaveLength(4)
  })

  it('moves only the leftmost Virus in One mode', () => {
    const state = playFourCards(stateWithTwoVirusesForP4('one'))
    const movedViruses = state.lastOutcome?.virusEvents.filter((event) => event.type === 'move') ?? []

    expect(movedViruses).toMatchObject([
      { virusId: 'virus-4', fromIndex: 2, toIndex: 0, activated: true },
    ])
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'transfer',
      fromId: 'p4',
      toId: 'p1',
      virusId: 'virus-4',
    }))
    expect(state.hands.p4.some((item) => item.id === 'virus-1')).toBe(true)
  })

  it('transfers every exposed Virus per owner in All mode', () => {
    let state = stateWithCards([0, 1, 2, 3])
    const viruses = players.flatMap((player) =>
      state.hands[player.id].filter((item): item is VirusCard => item.kind === 'virus'),
    )
    state = {
      ...state,
      hands: {
        p1: state.hands.p1.filter((item) => item.kind !== 'virus'),
        p2: [
          ...viruses.slice(0, 2).map((virus) => ({ ...virus, ownerId: 'p2', active: true })),
          ...state.hands.p2.filter((item) => item.kind !== 'virus'),
        ],
        p3: [
          { ...viruses[2], ownerId: 'p3', active: true },
          ...state.hands.p3.filter((item) => item.kind !== 'virus'),
        ],
        p4: [
          { ...viruses[3], ownerId: 'p4', active: true },
          ...state.hands.p4.filter((item) => item.kind !== 'virus'),
        ],
      },
    }
    state = playFourCards(state)

    expect(virusCounts(state)).toEqual({ p1: 4, p2: 0, p3: 0, p4: 0 })
  })

  it('transfers Viruses exposed by playing the card in front of them', () => {
    let state = stateWithCards([0, 1, 2, 3])
    state = {
      ...state,
      hands: Object.fromEntries(players.map((player) => [
        player.id,
        state.hands[player.id].map((item) =>
          item.kind === 'virus' ? { ...item, active: true } : item,
        ),
      ])),
    }
    state = playFourCards(state)

    expect(virusCounts(state)).toEqual({ p1: 4, p2: 0, p3: 0, p4: 0 })
  })

  it('does not transfer Active Viruses or change the lead on a canceled trick', () => {
    let state = stateWithCards([2, 2, 6, 6])
    state = {
      ...state,
      hands: Object.fromEntries(players.map((player) => [
        player.id,
        state.hands[player.id].map((item) =>
          item.kind === 'virus' ? { ...item, active: true } : item,
        ),
      ])),
    }
    state = playFourCards(state)

    expect(virusCounts(state)).toEqual({ p1: 1, p2: 1, p3: 1, p4: 1 })
    expect(state.leaderPlayerId).toBe('p2')
    expect(state.lastOutcome?.canceled).toBe(true)
    expect(state.lastOutcome?.virusEvents).toEqual([])
    for (const player of players) {
      expect(state.hands[player.id].map((item) => item.id)).toEqual(
        state.lastOutcome?.handsBefore[player.id].map((item) => item.id),
      )
    }
    expect(state.log.some((entry) => entry.kind.startsWith('virus-'))).toBe(false)
  })

  it('tracks a zero-Virus quiet streak across tricks', () => {
    let state = stateWithCards([0, 1, 2, 3])
    const extraCards = state.drawPile.slice(0, 6)
    const viruses = players.flatMap((player) =>
      state.hands[player.id].filter((item): item is VirusCard => item.kind === 'virus'),
    )
    const cards = Object.fromEntries(players.map((player) => [
      player.id,
      state.hands[player.id].find((item): item is PlayCard => item.kind !== 'virus')!,
    ]))
    state = {
      ...state,
      drawPile: state.drawPile.slice(6),
      hands: {
        p1: [cards.p1],
        p2: [
          extraCards[0],
          ...viruses.slice(0, 2).map((virus) => ({ ...virus, ownerId: 'p2' })),
          cards.p2,
        ],
        p3: [
          extraCards[1],
          { ...viruses[2], ownerId: 'p3' },
          cards.p3,
        ],
        p4: [
          ...extraCards.slice(2, 6),
          { ...viruses[3], ownerId: 'p4' },
          cards.p4,
        ],
      },
      quietTrickStreaks: { p1: 9, p2: 0, p3: 0, p4: 0 },
    }
    state = playFourCards(state)

    expect(state.quietTrickStreaks.p1).toBe(10)
    expect(state.winnerIds).toEqual(['p1'])
    expect(state.phase).toBe('game-over')
  })

  it('counts ten trick wins across rounds when the player has no Viruses', () => {
    let state = stateWithCards([0, 1, 2, 3])
    const viruses = players.flatMap((player) =>
      state.hands[player.id].filter((item): item is VirusCard => item.kind === 'virus'),
    )
    state = {
      ...state,
      hands: {
        p1: [
          ...state.hands.p1.filter((item) => item.kind !== 'virus'),
          ...viruses.slice(0, 2).map((virus) => ({ ...virus, ownerId: 'p1' })),
        ],
        p2: [
          ...state.hands.p2.filter((item) => item.kind !== 'virus'),
          { ...viruses[2], ownerId: 'p2' },
        ],
        p3: [
          ...state.hands.p3.filter((item) => item.kind !== 'virus'),
          { ...viruses[3], ownerId: 'p3' },
        ],
        p4: state.hands.p4.filter((item) => item.kind !== 'virus'),
      },
      roundNumber: 2,
      totalTricksPlayed: 9,
      trickWins: { p1: 0, p2: 0, p3: 0, p4: 9 },
    }
    state = playFourCards(state)

    expect(state.winnerIds).toEqual(['p4'])
    expect(state.totalTricksPlayed).toBe(10)
  })

  it('wins on the tenth trick when the last Virus is transferred away in that trick', () => {
    const initial = stateWithCards([0, 1, 2, 7])
    const p4Virus = initial.hands.p4.find((item): item is VirusCard => item.kind === 'virus')
    const p4Card = initial.hands.p4.find((item): item is PlayCard => item.kind !== 'virus')
    if (!p4Virus || !p4Card) throw new Error('Expected Player 4 to have a card and Virus.')

    const state = playFourCards({
      ...initial,
      hands: {
        ...initial.hands,
        p4: [{ ...p4Virus, active: true }, p4Card],
      },
      trickWins: { ...initial.trickWins, p4: 9 },
    })

    expect(state.lastOutcome?.winnerId).toBe('p4')
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'transfer',
      fromId: 'p4',
      toId: 'p1',
    }))
    expect(virusCounts(state).p4).toBe(0)
    expect(state.winnerIds).toEqual(['p4'])
    expect(state.phase).toBe('game-over')
  })

  it('wins after losing the last Virus when already at ten trick wins', () => {
    const initial = stateWithCards([0, 1, 7, 3])
    const p4Virus = initial.hands.p4.find((item): item is VirusCard => item.kind === 'virus')
    const p4Card = initial.hands.p4.find((item): item is PlayCard => item.kind !== 'virus')
    if (!p4Virus || !p4Card) throw new Error('Expected Player 4 to have a card and Virus.')

    const state = playFourCards({
      ...initial,
      hands: {
        ...initial.hands,
        p4: [{ ...p4Virus, active: true }, p4Card],
      },
      trickWins: { ...initial.trickWins, p4: 10 },
    })

    expect(state.lastOutcome?.winnerId).toBe('p3')
    expect(state.lastOutcome?.virusEvents).toContainEqual(expect.objectContaining({
      type: 'transfer',
      fromId: 'p4',
      toId: 'p1',
    }))
    expect(virusCounts(state).p4).toBe(0)
    expect(state.winnerIds).toEqual(['p4'])
    expect(state.phase).toBe('game-over')
  })
})

describe('Virus abilities', () => {
  it('spends the leftmost Active Virus in place and allows one use per player per trick', () => {
    const state = stateWithVirusAbility('reverse-hierarchy')
    const before = state.hands.p1
    const activeIndex = before.findIndex((item) => item.kind === 'virus' && item.active)
    const used = activateVirusAbility(state)

    expect(used.hands.p1.map((item) => item.id)).toEqual(before.map((item) => item.id))
    expect(used.hands.p1[activeIndex]).toMatchObject({ kind: 'virus', active: false })
    expect(used.abilityUsedPlayerIds).toEqual(['p1'])
    expect(canUseVirusAbility(used, 'p1')).toBe(false)
    expect(() => activateVirusAbility(used)).toThrow('on your turn')
  })

  it('reverses winner and Virus-transfer hierarchy while keeping numeric spread behavior', () => {
    let state = stateWithVirusAbility('reverse-hierarchy', [0, 2, 4, 7])
    const p2Virus = state.hands.p2.find((item): item is VirusCard => item.kind === 'virus')
    if (!p2Virus) throw new Error('Expected Player 2 to have a Virus.')
    state = {
      ...state,
      hands: {
        ...state.hands,
        p2: [
          { ...p2Virus, active: true },
          ...state.hands.p2.filter((item) => item.id !== p2Virus.id),
        ],
      },
    }
    state = activateVirusAbility(state)
    const firstCard = getPlayableCards(state, 'p1')[0]
    if (!firstCard) throw new Error('Expected Player 1 to have a card.')
    state = playCard(state, firstCard.id)
    state = finishCurrentTrick(state)

    expect(state.lastOutcome).toMatchObject({
      winnerId: 'p1',
      highestValue: 0,
      lowestValue: 7,
      hierarchyReversed: true,
    })
    expect(state.lastOutcome?.virusEvents).toContainEqual(
      expect.objectContaining({ type: 'transfer', fromId: 'p2', toId: 'p4', virusId: p2Virus.id }),
    )
  })

  it('resets an opponent Virus to the right while preserving its status', () => {
    let state = stateWithVirusAbility('reset-virus')
    const p2Virus = state.hands.p2.find((item): item is VirusCard => item.kind === 'virus')
    if (!p2Virus) throw new Error('Expected Player 2 to have a Virus.')
    state = {
      ...state,
      hands: {
        ...state.hands,
        p2: [
          { ...p2Virus, active: true },
          ...state.hands.p2.filter((item) => item.id !== p2Virus.id),
        ],
      },
    }

    const used = activateVirusAbility(state, p2Virus.id)
    const resetVirus = used.hands.p2.at(-1)

    expect(resetVirus).toMatchObject({ id: p2Virus.id, kind: 'virus', active: true })
    expect(used.trickStartVirusIds.some((entry) => entry.virusId === p2Virus.id)).toBe(false)
  })

  it('exposes a selected Dormant opponent Virus at the far left', () => {
    const state = stateWithVirusAbility('expose-virus')
    const p2Virus = state.hands.p2.find((item): item is VirusCard => item.kind === 'virus')
    if (!p2Virus) throw new Error('Expected Player 2 to have a Virus.')

    expect(getVirusAbilityTargets(state).map((virus) => virus.id)).toContain(p2Virus.id)
    const used = activateVirusAbility(state, p2Virus.id)

    expect(used.hands.p2[0]).toMatchObject({ id: p2Virus.id, kind: 'virus', active: true })
    expect(used.trickStartVirusIds.some((entry) => entry.virusId === p2Virus.id)).toBe(false)
  })

  it('removes the ability user’s own card from all trick resolution', () => {
    let state = stateWithVirusAbility('destroy-own-play', [3, 3, 3, 7])
    state = activateVirusAbility(state)
    const ownCard = getPlayableCards(state, 'p1')[0]
    if (!ownCard) throw new Error('Expected Player 1 to have a card.')
    state = playCard(state, ownCard.id)
    expect(state.trick[0]).toMatchObject({ playerId: 'p1', destroyed: true })
    state = finishCurrentTrick(state)

    expect(state.lastOutcome).toMatchObject({
      winnerId: 'p4',
      exposedPlayerIds: [],
    })
  })
})

describe('hand constraints', () => {
  it('requires cards between two Viruses to be played first', () => {
    const state = createNewGame(players, () => 0)
    const hand = state.hands.p1
    const numberCard = hand.find((item) => item.kind === 'number')
    const virus = hand.find((item) => item.kind === 'virus')
    if (!numberCard || numberCard.kind !== 'number' || !virus || virus.kind !== 'virus') {
      throw new Error('Expected a number card and Virus.')
    }
    const otherCard = hand.find((item) => item.kind === 'number' && item.id !== numberCard.id)
    if (!otherCard || otherCard.kind !== 'number') throw new Error('Expected a second number card.')

    const constrainedState: GameState = {
      ...state,
      hands: {
        ...state.hands,
        p1: [
          { ...virus, id: 'virus-left' },
          numberCard,
          { ...virus, id: 'virus-right' },
          otherCard,
        ],
      },
    }

    expect(getPlayableCards(constrainedState, 'p1').map((card) => card.id)).toEqual([numberCard.id])
  })

  it('only awards the all-Virus win when every collected Virus is Active', () => {
    const play = (ownVirusActive: boolean) => {
      const base = stateWithCards([1, 3, 4, 5])
      const viruses = players.map((player) =>
        base.hands[player.id].find((item): item is VirusCard => item.kind === 'virus')!,
      )
      const card = (id: string) => base.hands[id].find((item): item is PlayCard => item.kind !== 'virus')!
      const state: GameState = {
        ...base,
        hands: {
          p1: [{ ...viruses[0], active: ownVirusActive }, { ...viruses[1], active: true }, { ...viruses[2], active: true }, card('p1')],
          p2: [card('p2')],
          p3: [card('p3')],
          p4: [{ ...viruses[3], active: true }, card('p4')],
        },
        trickStartVirusIds: [{ virusId: viruses[3].id, ownerId: 'p4' }],
      }
      return playFourCards(state)
    }

    expect(play(false).winnerIds).toEqual([])
    expect(play(true).winnerIds).toEqual(['p1'])
  })

  it('only allows cards to the right of the rightmost Virus, falling back to any card', () => {
    const base = createNewGame(players, () => 0)
    const hand = base.hands.p1
    const virus = hand.find((item): item is VirusCard => item.kind === 'virus')!
    const cards = hand.filter((item): item is PlayCard => item.kind !== 'virus')
    const withHand = (items: HandItem[]) => ({ ...base, hands: { ...base.hands, p1: items } })

    const rightOnly = getPlayableCards(withHand([cards[0], virus, cards[1], cards[2]]), 'p1')
    expect(rightOnly.map((card) => card.id)).toEqual([cards[1].id, cards[2].id])

    const none = getPlayableCards(withHand([cards[0], cards[1], virus]), 'p1')
    expect(none.map((card) => card.id)).toEqual([cards[0].id, cards[1].id])
  })

  it('lets a player choose Joker placement before their first play', () => {
    let state = createNewGame(players, () => 0)
    const allCards = [
      ...state.drawPile,
      ...players.flatMap((player) =>
        state.hands[player.id].filter((item): item is PlayCard => item.kind !== 'virus'),
      ),
    ]
    const joker = allCards.find((item) => item.kind === 'joker')
    if (!joker || joker.kind !== 'joker') throw new Error('Expected a Joker in the dealt cards.')
    state = {
      ...state,
      drawPile: state.drawPile.filter((card) => card.id !== joker.id),
      hands: Object.fromEntries(players.map((player) => [
        player.id,
        player.id === 'p1'
          ? state.hands[player.id].some((item) => item.id === joker.id)
            ? state.hands[player.id]
            : [...state.hands[player.id], joker]
          : state.hands[player.id].filter((item) => item.id !== joker.id),
      ])),
      phase: 'playing',
      currentPlayerId: 'p1',
    }

    const left = setJokerSide(state, 'left')
    expect(left.hands.p1[0].kind).toBe('joker')
    expect(() => setJokerSide({
      ...left,
      jokerSideLockedByPlayer: { ...left.jokerSideLockedByPlayer, p1: true },
    }, 'right')).toThrow('Joker position is locked')
  })
})

describe('round flow', () => {
  it('plays a complete round and redeals while preserving Virus ownership', () => {
    let state = createNewGame(players, () => 0)
    let actions = 0

    while (state.phase !== 'round-complete' && state.phase !== 'game-over' && actions < 80) {
      actions += 1
      if (state.phase === 'handoff') {
        state = revealTurn(state)
      } else if (state.phase === 'playing') {
        const card = getPlayableCards(state, state.currentPlayerId)[0]
        if (!card) throw new Error('A player has no legal card.')
        state = playCard(state, card.id)
      } else if (state.phase === 'joker-handoff') {
        state = revealJokerChoice(state)
      } else if (state.phase === 'joker-choice') {
        const target = getJokerCopyTargets(state)[0]
        if (target === undefined) throw new Error('Expected a Joker copy target.')
        state = chooseJokerCopy(state, target)
      }
    }

    expect(['round-complete', 'game-over']).toContain(state.phase)
    if (state.phase === 'round-complete') {
      expect(state.tricksPlayedThisRound).toBe(state.roundTrickLimit)
      const virusCountsBefore = virusCounts(state)
      const nextRound = startNextRound(state, () => 0)
      expect(nextRound.roundNumber).toBe(2)
      expect(virusCounts(nextRound)).toEqual(virusCountsBefore)
      expect(Object.values(nextRound.hands).every((hand) => hand.length === 8)).toBe(true)
    }
  })
})
