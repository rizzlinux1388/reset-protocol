import {
  playCardDeal,
  playCardSnap,
  playRoundComplete,
  playTrickCancel,
  playTrickWin,
  playVirusExpose,
  playVirusMove,
  playVirusReset,
  playVirusTransfer,
} from '../game/sound'
import {
  chooseDestroyTarget,
  chooseJokerCopy,
  activateVirusAbility,
  canUseVirusAbility,
  createNewGame,
  getDestroyTargets,
  getJokerCopyTargets,
  getPlayableCards,
  getVirusAbilityTargets,
  playCard,
  revealJokerChoice,
  revealTurn,
  setDebugVirusAbility,
  setJokerSide,
  startNextRound,
} from '../game/engine'
import { readMatchSave, writeMatchSave } from '../game/save'
import type { MatchSave } from '../game/save'
import { appendReplayFrame, createReplayHistory } from '../game/replay'
import type { ReplayHistory } from '../game/replay'
import type { GameState, Player, PlayerId } from '../game/types'
import { getBot } from '../sim/bots'
import {
  renderLauncher,
  type LauncherControl,
  type LauncherDifficulty,
  type LauncherOverlay,
  type LauncherSettings,
  type LauncherTheme,
} from './render'

const HUMAN_ID: PlayerId = 'player-1'
const DIRECTION_REPEAT_DELAY_MS = 360
const DIRECTION_REPEAT_INTERVAL_MS = 155
const AXIS_THRESHOLD = 0.55
const MAX_NAME_LENGTH = 24
type Direction = 'up' | 'down' | 'left' | 'right'

const canvasElement = document.getElementById('game-canvas') as HTMLCanvasElement | null
if (!canvasElement || typeof canvasElement.getContext !== 'function') {
  throw new Error('jsgamelauncher requires a 2D canvas game surface.')
}

const canvas = canvasElement

function getCanvasContext(): CanvasRenderingContext2D {
  const context = canvas.getContext('2d')
  if (context === null) throw new Error('Unable to create the 2D game canvas context.')
  return context
}

const ctx = getCanvasContext()

function saveNoticeFor(result: ReturnType<typeof readMatchSave>): string {
  if (result.status === 'invalid') {
    return 'Saved match is invalid. Starting a new match will replace it.'
  }
  if (result.status === 'unavailable') {
    return 'Match saving is unavailable; progress may not survive closing the game.'
  }
  return ''
}

const initialSave = readMatchSave()
let savedMatch: MatchSave | null = initialSave.status === 'saved' ? initialSave.save : null
let saveNotice = saveNoticeFor(initialSave)

function savedTheme(): LauncherTheme {
  try {
    const saved = localStorage.getItem('roundabout-theme')
    return saved === 'dossier' || saved === 'classic' ? saved : 'victorian'
  } catch {
    return 'victorian'
  }
}

const settings: LauncherSettings = {
  name: '',
  difficulty: 'normal',
  movement: 'all',
  destroy: false,
  virusAbilities: false,
  debugVirusAbility: null,
  theme: savedTheme(),
}

const DEBUG_ABILITY_OPTIONS: Array<GameState['debugVirusAbility']> = [
  null,
  'reverse-hierarchy',
  'reset-virus',
  'expose-virus',
  'destroy-own-play',
]

let game: GameState | null = null
let replayHistory: ReplayHistory | null = null
let overlay: LauncherOverlay = 'none'
let rulesPage = 0
let logPage = 0
let seenTrick = 0
let movementReplayStartedAt = 0
let connected = false
let selectedId = 'start'
let controls: LauncherControl[] = []
let scheduledKey = ''
let autoTimer: ReturnType<typeof setTimeout> | null = null
let previousSelect = false
let previousBack = false
let previousHands = false
let previousDirection: Direction | null = null
let directionStartedAt = 0
let lastDirectionMoveAt = 0

function botName(): string {
  if (settings.difficulty === 'easy') return 'random'
  if (settings.difficulty === 'hard') return 'quiet-streak'
  return 'strategist'
}

function makePlayers(name: string): Player[] {
  return [
    { id: HUMAN_ID, name: name.trim() || 'You' },
    { id: 'player-2', name: 'Ada' },
    { id: 'player-3', name: 'Bram' },
    { id: 'player-4', name: 'Cleo' },
  ]
}

function pendingOutcome(): boolean {
  return Boolean(game?.lastOutcome && game.totalTricksPlayed > seenTrick)
}

function resetScheduledAction(): void {
  if (autoTimer !== null) clearTimeout(autoTimer)
  autoTimer = null
  scheduledKey = ''
}

function updateGame(next: GameState): void {
  if (game && next.totalTricksPlayed > game.totalTricksPlayed && next.lastOutcome) {
    const out = next.lastOutcome
    if (out.canceled) playTrickCancel()
    else playTrickWin()
    const ev = out.virusEvents[0]
    if (ev) {
      if (ev.type === 'expose') playVirusExpose()
      else if (ev.type === 'transfer') playVirusTransfer()
      else if (ev.type === 'reset') playVirusReset()
      else playVirusMove()
    }
    if (next.phase === 'round-complete' || next.phase === 'game-over') {
      playRoundComplete()
    }
  } else if (game && next.trick.length > game.trick.length) {
    playCardSnap()
  }
  game = next
  const label = next.log.at(-1)?.text ?? `Round ${next.roundNumber}, trick ${next.tricksPlayedThisRound + 1}`
  replayHistory = replayHistory
    ? appendReplayFrame(replayHistory, next, label)
    : createReplayHistory(next)
  scheduledKey = ''
  persistGame()
}

function cycleDebugVirusAbility(direction: -1 | 1): void {
  const index = DEBUG_ABILITY_OPTIONS.indexOf(settings.debugVirusAbility)
  const nextIndex = (index + direction + DEBUG_ABILITY_OPTIONS.length) % DEBUG_ABILITY_OPTIONS.length
  const ability = DEBUG_ABILITY_OPTIONS[nextIndex]
  settings.debugVirusAbility = ability
  if (game?.phase === 'round-complete') {
    updateGame(setDebugVirusAbility(game, ability))
  }
}

function persistGame(): void {
  if (!game) return
  const result = writeMatchSave({
    game,
    seenTrick,
    difficulty: settings.difficulty,
    ...(replayHistory ? { replayHistory } : {}),
  })
  if (result.status === 'saved') {
    savedMatch = result.save
    saveNotice = ''
  } else {
    saveNotice = 'Match saving failed; progress may not survive closing the game.'
  }
}

function startGame(): void {
  playCardDeal()
  seenTrick = 0
  overlay = 'none'
  selectedId = ''
  const next = createNewGame(makePlayers(settings.name), Math.random, {
    virusMovementMode: settings.movement,
    destroyCardMode: settings.destroy,
    virusAbilitiesEnabled: settings.virusAbilities || settings.debugVirusAbility !== null,
    debugVirusAbility: settings.debugVirusAbility,
  })
  game = next
  replayHistory = createReplayHistory(next)
  scheduledKey = ''
  persistGame()
}

function setTheme(theme: LauncherTheme): void {
  settings.theme = theme
  try {
    localStorage.setItem('roundabout-theme', theme)
  } catch {
    // Theme persistence is optional in embedded runtimes.
  }
}

function back(): void {
  if (overlay !== 'none') {
    overlay = 'none'
    selectedId = ''
  }
}

function appendName(value: string): void {
  if (settings.name.length >= MAX_NAME_LENGTH) return
  settings.name += value
}

function handleAction(action: string): void {
  if (action.startsWith('difficulty:')) {
    settings.difficulty = action.slice('difficulty:'.length) as LauncherDifficulty
  } else if (action.startsWith('theme:')) {
    setTheme(action.slice('theme:'.length) as LauncherTheme)
  } else if (action.startsWith('movement:')) {
    settings.movement = action.slice('movement:'.length) as LauncherSettings['movement']
  } else if (action === 'debug-ability:prev') {
    cycleDebugVirusAbility(-1)
  } else if (action === 'debug-ability:next') {
    cycleDebugVirusAbility(1)
  } else if (action.startsWith('destroy:') && action !== 'destroy:on' && action !== 'destroy:off') {
    if (game?.phase === 'destroy-choice') {
      updateGame(chooseDestroyTarget(game, action.slice('destroy:'.length)))
    }
  } else if (action === 'destroy:on') {
    settings.destroy = true
  } else if (action === 'destroy:off') {
    settings.destroy = false
  } else if (action === 'abilities:on') {
    settings.virusAbilities = true
  } else if (action === 'abilities:off') {
    settings.virusAbilities = false
    settings.debugVirusAbility = null
  } else if (action === 'ability:use' && game?.phase === 'playing') {
    updateGame(activateVirusAbility(game))
  } else if (action.startsWith('ability-target:') && game?.phase === 'playing') {
    updateGame(activateVirusAbility(game, action.slice('ability-target:'.length)))
  } else if (action === 'open-rules') {
    rulesPage = 0
    overlay = 'rules'
  } else if (action === 'open-log') {
    logPage = 0
    overlay = 'log'
  } else if (action === 'open-virus-replay' && game?.lastOutcome && pendingOutcome()) {
    movementReplayStartedAt = Date.now()
    overlay = 'virus-replay'
    selectedId = 'virus-replay-back'
  } else if (action === 'replay-virus-movement' && overlay === 'virus-replay') {
    movementReplayStartedAt = Date.now()
  } else if (action === 'toggle-hands') {
    if (game && (overlay === 'none' || overlay === 'hands')) {
      overlay = overlay === 'hands' ? 'none' : 'hands'
      selectedId = ''
    }
  } else if (action === 'close-overlay') {
    overlay = 'none'
  } else if (action === 'close-virus-replay') {
    overlay = 'none'
    selectedId = ''
  } else if (action === 'rules:prev') {
    rulesPage = Math.max(0, rulesPage - 1)
  } else if (action === 'rules:next') {
    rulesPage = Math.min(3, rulesPage + 1)
  } else if (action === 'log:older') {
    logPage += 1
  } else if (action === 'log:newer') {
    logPage = Math.max(0, logPage - 1)
  } else if (action === 'edit-name') {
    overlay = 'name'
  } else if (action.startsWith('name:char:')) {
    appendName(action.slice('name:char:'.length))
  } else if (action === 'name:space') {
    appendName(' ')
  } else if (action === 'name:backspace') {
    settings.name = settings.name.slice(0, -1)
  } else if (action === 'name:clear') {
    settings.name = ''
  } else if (action === 'start') {
    startGame()
  } else if (action === 'resume-game' && savedMatch) {
    game = savedMatch.game
    replayHistory = savedMatch.replayHistory
      ?? createReplayHistory(savedMatch.game, 'Saved game checkpoint')
    seenTrick = savedMatch.seenTrick
    settings.name = savedMatch.game.players.find((player) => player.id === HUMAN_ID)?.name ?? ''
    settings.difficulty = savedMatch.difficulty
    settings.movement = savedMatch.game.virusMovementMode
    settings.destroy = savedMatch.game.destroyCardMode
    settings.virusAbilities = savedMatch.game.virusAbilitiesEnabled
    settings.debugVirusAbility = savedMatch.game.debugVirusAbility
    overlay = 'none'
    selectedId = ''
    persistGame()
  } else if (action === 'exit' || action === 'play-again') {
    resetScheduledAction()
    game = null
    seenTrick = 0
    overlay = 'none'
    selectedId = 'start'
  } else if (action === 'continue' && game) {
    seenTrick = game.totalTricksPlayed
    selectedId = ''
    persistGame()
  } else if (action === 'next-round' && game) {
    updateGame(startNextRound(game))
    selectedId = ''
  } else if (action.startsWith('joker:') && game?.phase === 'playing') {
    const side = action.slice('joker:'.length)
    if (side === 'left' || side === 'right') updateGame(setJokerSide(game, side))
  } else if (action.startsWith('play:') && game?.phase === 'playing') {
    updateGame(playCard(game, action.slice('play:'.length)))
  } else if (action.startsWith('joker-copy:') && game?.phase === 'joker-choice') {
    const value = Number(action.slice('joker-copy:'.length))
    if (Number.isInteger(value)) updateGame(chooseJokerCopy(game, value))
  }
}

function getPreferredControl(): LauncherControl | undefined {
  const preferredIds = overlay === 'rules'
    ? ['rules-close']
    : overlay === 'log'
      ? ['log-close']
      : overlay === 'name'
        ? ['name-done']
        : overlay === 'hands'
          ? ['hands-close']
          : overlay === 'virus-replay'
            ? ['virus-replay-back']
        : !game
          ? savedMatch ? ['resume-game'] : ['start']
          : pendingOutcome()
            ? ['continue']
            : game.phase === 'round-complete'
              ? ['next-round']
              : game.phase === 'game-over'
                ? ['play-again']
                : game.phase === 'joker-choice' && game.currentPlayerId === HUMAN_ID
                  ? ['joker-copy-']
                  : game.phase === 'destroy-choice' && game.currentPlayerId === HUMAN_ID
                    ? ['destroy-target-']
                    : ['card-']
  return preferredIds
    .map((prefix) => controls.find((control) => control.id === prefix || control.id.startsWith(prefix)))
    .find((control) => control !== undefined)
}

function normalizeFocus(): void {
  if (controls.some((control) => control.id === selectedId)) return
  selectedId = getPreferredControl()?.id ?? controls[0]?.id ?? ''
}

function moveFocus(direction: Direction): void {
  if (controls.length === 0) return
  const current = controls.find((control) => control.id === selectedId) ?? getPreferredControl() ?? controls[0]
  if (!current) return
  const currentX = current.x + current.width / 2
  const currentY = current.y + current.height / 2
  const candidates = controls.flatMap((control) => {
    if (control.id === current.id) return []
    const x = control.x + control.width / 2
    const y = control.y + control.height / 2
    const primary = direction === 'left'
      ? currentX - x
      : direction === 'right'
        ? x - currentX
        : direction === 'up' ? currentY - y : y - currentY
    if (primary <= 1) return []
    const cross = direction === 'left' || direction === 'right'
      ? Math.abs(currentY - y)
      : Math.abs(currentX - x)
    return [{ control, score: primary + cross * 2.5 }]
  }).sort((left, right) => left.score - right.score)
  if (candidates[0]) selectedId = candidates[0].control.id
}

function readDirection(pad: Gamepad): Direction | null {
  if (pad.buttons[12]?.pressed) return 'up'
  if (pad.buttons[13]?.pressed) return 'down'
  if (pad.buttons[14]?.pressed) return 'left'
  if (pad.buttons[15]?.pressed) return 'right'
  const horizontal = pad.axes[0] ?? 0
  const vertical = pad.axes[1] ?? 0
  if (Math.max(Math.abs(horizontal), Math.abs(vertical)) < AXIS_THRESHOLD) return null
  if (Math.abs(horizontal) > Math.abs(vertical)) return horizontal < 0 ? 'left' : 'right'
  return vertical < 0 ? 'up' : 'down'
}

function activateSelected(): void {
  const control = controls.find((item) => item.id === selectedId) ?? getPreferredControl()
  if (control && !control.disabled) handleAction(control.action)
}

function onKeyDown(event: KeyboardEvent): void {
  if (overlay === 'name') {
    if (event.key === 'Backspace') {
      event.preventDefault()
      settings.name = settings.name.slice(0, -1)
    } else if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault()
      overlay = 'none'
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      appendName(event.key)
    }
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    moveFocus('up')
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    moveFocus('down')
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    moveFocus('left')
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    moveFocus('right')
  } else if (
    event.key.toLowerCase() === 'y'
    && game
    && (overlay === 'none' || overlay === 'hands')
  ) {
    event.preventDefault()
    handleAction('toggle-hands')
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    activateSelected()
  } else if (event.key === 'Escape' || event.key === 'Backspace') {
    event.preventDefault()
    back()
  }
}

function clickAt(event: MouseEvent): void {
  const bounds = canvas.getBoundingClientRect()
  const x = ((event.clientX - bounds.left) / bounds.width) * 640
  const y = ((event.clientY - bounds.top) / bounds.height) * 480
  const control = [...controls].reverse().find((item) =>
    x >= item.x && x <= item.x + item.width && y >= item.y && y <= item.y + item.height,
  )
  if (control) {
    selectedId = control.id
    handleAction(control.action)
  }
}

function connectedGamepad(): Gamepad | undefined {
  return [...(navigator.getGamepads?.() ?? [])].find((pad): pad is Gamepad =>
    pad !== null && pad.connected,
  )
}

function readControllerInput(now: number): void {
  const pad = connectedGamepad()
  connected = Boolean(pad)
  if (!pad) {
    previousSelect = false
    previousBack = false
    previousHands = false
    previousDirection = null
    return
  }
  const direction = readDirection(pad)
  if (direction !== previousDirection) {
    previousDirection = direction
    if (direction) {
      directionStartedAt = now
      lastDirectionMoveAt = now
      moveFocus(direction)
    }
  } else if (
    direction
    && now - directionStartedAt >= DIRECTION_REPEAT_DELAY_MS
    && now - lastDirectionMoveAt >= DIRECTION_REPEAT_INTERVAL_MS
  ) {
    lastDirectionMoveAt = now
    moveFocus(direction)
  }
  const selectPressed = pad.buttons[0]?.pressed ?? false
  if (selectPressed && !previousSelect) activateSelected()
  previousSelect = selectPressed
  const backPressed = pad.buttons[1]?.pressed ?? false
  if (backPressed && !previousBack) back()
  previousBack = backPressed
  const handsPressed = pad.buttons[3]?.pressed ?? false
  if (handsPressed && !previousHands) handleAction('toggle-hands')
  previousHands = handsPressed
}

function runBotAction(state: GameState): GameState {
  const bot = getBot(botName())
  const playerId = state.currentPlayerId
  const context = { state, playerId, random: Math.random }
  if (state.phase === 'playing') {
    let next = state
    const hasJoker = next.hands[playerId].some((item) => item.kind === 'joker')
    if (hasJoker && !next.jokerSideLockedByPlayer[playerId]) {
      const turnContext = { state: next, playerId, random: Math.random }
      next = setJokerSide(next, bot.chooseJokerSide(turnContext))
    }
    if (canUseVirusAbility(next, playerId)) {
      const abilityContext = { state: next, playerId, random: Math.random }
      const decision = bot.chooseVirusAbility(abilityContext, getVirusAbilityTargets(next))
      if (decision.use) next = activateVirusAbility(next, decision.targetVirusId)
    }
    const turnContext = { state: next, playerId, random: Math.random }
    const legal = getPlayableCards(next, playerId)
    return playCard(next, bot.chooseCard({ ...turnContext, state: next }, legal).id)
  }
  if (state.phase === 'destroy-choice') {
    const target = bot.chooseDestroyTarget(context, getDestroyTargets(state))
    return chooseDestroyTarget(state, target.card.id)
  }
  if (state.phase === 'joker-choice') {
    return chooseJokerCopy(
      state,
      bot.chooseJokerCopy(context, getJokerCopyTargets(state)),
    )
  }
  return state
}

function scheduleAutomaticAction(): void {
  if (!game || overlay !== 'none' || pendingOutcome() || autoTimer !== null) return
  const state = game
  const currentIsHuman = state.currentPlayerId === HUMAN_ID
  const key = `${state.phase}:${state.currentPlayerId}:${state.trick.length}:${state.totalTricksPlayed}:${state.jokerChooserIndex}`
  if (scheduledKey === key) return

  let delay = 0
  let advance: (() => GameState) | null = null
  if (state.phase === 'handoff') {
    delay = 250
    advance = () => revealTurn(state)
  } else if (state.phase === 'joker-handoff') {
    delay = 350
    advance = () => revealJokerChoice(state)
  } else if (
    (state.phase === 'playing' || state.phase === 'destroy-choice' || state.phase === 'joker-choice')
    && !currentIsHuman
  ) {
    delay = 550
    advance = () => runBotAction(state)
  }

  if (!advance) return
  scheduledKey = key
  const run = advance
  autoTimer = setTimeout(() => {
    autoTimer = null
    if (game !== state) return
    updateGame(run())
    selectedId = ''
  }, delay)
}

function frame(now: number): void {
  readControllerInput(now)
  scheduleAutomaticAction()
  controls = renderLauncher(ctx, canvas.width, canvas.height, {
    game,
    settings,
    overlay,
    selectedId,
    rulesPage,
    logPage,
    seenTrick,
    movementReplayStartedAt,
    connected,
    resumeAvailable: savedMatch !== null,
    saveNotice,
  })
  normalizeFocus()
  requestAnimationFrame(frame)
}

window.addEventListener('keydown', onKeyDown)
if (typeof canvas.addEventListener === 'function') {
  canvas.addEventListener('click', clickAt)
}
requestAnimationFrame(frame)
