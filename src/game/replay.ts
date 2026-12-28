import type { GameState, LogEntry } from './types'

export interface ReplayFrame {
  state: Omit<GameState, 'log'>
  logLength: number
  label: string
}

export interface ReplayHistory {
  log: LogEntry[]
  frames: ReplayFrame[]
}

function frameFor(game: GameState, label: string): ReplayFrame {
  const { log, ...state } = game
  return { state, logLength: log.length, label }
}

export function createReplayHistory(game: GameState, label = 'Match start'): ReplayHistory {
  return {
    log: game.log,
    frames: [frameFor(game, label)],
  }
}

export function appendReplayFrame(
  history: ReplayHistory,
  game: GameState,
  label: string,
): ReplayHistory {
  return {
    log: game.log,
    frames: [...history.frames, frameFor(game, label)],
  }
}

export function gameAtReplayFrame(history: ReplayHistory, index: number): GameState {
  const frame = history.frames[index]
  if (!frame) throw new RangeError(`Replay frame ${index} does not exist.`)
  return { ...frame.state, log: history.log.slice(0, frame.logLength) }
}
