import { describe, expect, it, vi } from 'vitest'
import { createNewGame } from '../game/engine'
import { NUMBER_CARD_ICON_FILES } from '../game/card-icons'
import type { GameState, Player } from '../game/types'
import { renderLauncher } from './render'

const players: Player[] = [
  { id: 'p1', name: 'Ada' },
  { id: 'p2', name: 'Bram' },
  { id: 'p3', name: 'Cleo' },
  { id: 'p4', name: 'Dara' },
]

function context(): CanvasRenderingContext2D {
  const values = new Map<PropertyKey, unknown>()
  return new Proxy({} as CanvasRenderingContext2D, {
    get(_target, property) {
      if (property === 'measureText') {
        return (value: string) => ({ width: value.length * 6 })
      }
      return values.get(property) ?? (() => undefined)
    },
    set(_target, property, value) {
      values.set(property, value)
      return true
    },
  })
}

function gameWithVirusMovement(): GameState {
  const game = createNewGame(players, () => 0)
  const player = players[0]
  const hand = game.hands[player.id]
  const virusIndex = hand.findIndex((item) => item.kind === 'virus')
  const virus = hand[virusIndex]
  if (!virus || virus.kind !== 'virus' || virusIndex < 0) {
    throw new Error('Expected the first player to hold a Virus.')
  }
  const destinationIndex = virusIndex === 0 ? hand.length - 1 : 0
  const handsBefore = Object.fromEntries(
    players.map((entry) => [
      entry.id,
      game.hands[entry.id].map((item) => ({
        id: item.id,
        kind: item.kind === 'virus' ? 'virus' as const : 'card' as const,
        active: item.kind === 'virus' && item.active,
      })),
    ]),
  )
  const movedHand = [...hand]
  movedHand.splice(virusIndex, 1)
  movedHand.splice(destinationIndex, 0, { ...virus, active: true })

  return {
    ...game,
    totalTricksPlayed: 1,
    hands: { ...game.hands, [player.id]: movedHand },
    lastOutcome: {
      winnerId: player.id,
      highestValue: 7,
      lowestValue: 2,
      hierarchyReversed: false,
      canceled: false,
      exposedPlayerIds: [],
      canceledPlayerIds: [],
      virusEvents: [{
        type: 'move',
        playerId: player.id,
        virusId: virus.id,
        steps: 1,
        fromIndex: virusIndex,
        toIndex: destinationIndex,
        activated: true,
      }],
      handsBefore,
    },
  }
}

describe('launcher Virus Movement view', () => {
  it('opens from a movement result and offers replay and return controls', () => {
    const game = gameWithVirusMovement()
    const sharedView = {
      game,
      settings: {
        name: '',
        difficulty: 'normal' as const,
        movement: 'all' as const,
        destroy: false,
        virusAbilities: false,
        debugVirusAbility: null,
        theme: 'victorian' as const,
      },
      selectedId: '',
      rulesPage: 0,
      logPage: 0,
      seenTrick: 0,
      movementReplayStartedAt: Date.now(),
      connected: false,
      resumeAvailable: false,
      saveNotice: '',
    }

    const resultControls = renderLauncher(context(), 640, 480, {
      ...sharedView,
      overlay: 'none',
    })
    expect(resultControls.some((control) => control.action === 'open-virus-replay')).toBe(true)

    const replayControls = renderLauncher(context(), 640, 480, {
      ...sharedView,
      overlay: 'virus-replay',
    })
    expect(replayControls).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: 'replay-virus-movement' }),
      expect.objectContaining({ action: 'close-virus-replay' }),
    ]))
  })
})

describe('launcher number card icons', () => {
  it('loads the matching icon for every number card in the Victorian theme', () => {
    const imageSources: string[] = []
    class MockImage {
      complete = true
      naturalWidth = 128
      naturalHeight = 128
      private imageSource = ''

      set src(value: string) {
        this.imageSource = value
        imageSources.push(value)
      }

      get src(): string {
        return this.imageSource
      }
    }

    vi.stubGlobal('Image', MockImage)
    try {
      const game = createNewGame(players, () => 0)
      const availableCards = players.flatMap((player) =>
        game.hands[player.id].filter((item) => item.kind === 'number'),
      )
      const numberCards = Object.keys(NUMBER_CARD_ICON_FILES).map((value) => {
        const card = availableCards.find((item) => item.value === Number(value))
        if (!card) throw new Error(`Expected a card with value ${value}.`)
        return card
      })
      const virus = game.hands[players[0].id].find((item) => item.kind === 'virus')
      if (!virus) throw new Error('Expected the first player to hold a Virus.')
      const gameWithEachValue: GameState = {
        ...game,
        hands: { ...game.hands, [players[0].id]: [...numberCards, virus] },
      }

      renderLauncher(context(), 640, 480, {
        game: gameWithEachValue,
        settings: {
          name: '',
          difficulty: 'normal',
          movement: 'all',
          destroy: false,
          virusAbilities: false,
          debugVirusAbility: null,
          theme: 'victorian',
        },
        overlay: 'none',
        selectedId: '',
        rulesPage: 0,
        logPage: 0,
        seenTrick: 0,
        movementReplayStartedAt: Date.now(),
        connected: false,
        resumeAvailable: false,
        saveNotice: '',
      })

      expect(imageSources.map((source) => source.split('/').pop())).toEqual(
        expect.arrayContaining(Object.values(NUMBER_CARD_ICON_FILES)),
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
