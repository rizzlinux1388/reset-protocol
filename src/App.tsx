import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  chooseDestroyTarget,
  chooseJokerCopy,
  canUseVirusAbility,
  createNewGame,
  getDestroyTargets,
  getJokerCopyTargets,
  getPlayableCards,
  getVirusAbilityTargets,
  playCard,
  revealJokerChoice,
  revealTurn,
  setDebugVirusAbility as updateDebugVirusAbility,
  setJokerSide,
  startNextRound,
  activateVirusAbility,
} from './game/engine'
import { readMatchSave, writeMatchSave } from './game/save'
import type { MatchSave, SaveReadResult } from './game/save'
import { appendReplayFrame, createReplayHistory, gameAtReplayFrame } from './game/replay'
import type { ReplayHistory } from './game/replay'
import type {
  GameState,
  LogEntry,
  Player,
  PlayerId,
  PlayCard,
  TrickOutcome,
  VirusCard,
  VirusAbilityId,
  VirusMovementMode,
} from './game/types'
import { formatVirusEvent, virusEventLogKind } from './game/virus-log'
import { RulesSection } from './RulesSection'
import { SpecimenArtwork } from './SpecimenArtwork'
import { SPECIMENS, createSpecimenAssignments, specimenFormForId, specimenLabel } from './specimens'
import type { SpecimenForm } from './specimens'
import { getBot } from './sim/bots'
import { useGamepadNavigation } from './useGamepadNavigation'
import './App.css'
import './theme.css'
import './game-juice.css'
import {
  isSoundMuted,
  playBrassClick,
  playCardDeal,
  playCardSnap,
  playDestroyCard,
  playRoundComplete,
  playTrickCancel,
  playTrickWin,
  playVirusExpose,
  playVirusMove,
  playVirusReset,
  playVirusTransfer,
  toggleSoundMuted,
} from './game/sound'

const HUMAN_ID: PlayerId = 'player-1'
const BOT_DELAY_MS = 800

const VIRUS_ABILITY_LABELS: Record<VirusAbilityId, string> = {
  'reverse-hierarchy': 'Reverse hierarchy',
  'reset-virus': 'Reset an opponent Virus',
  'expose-virus': 'Expose an opponent Virus',
  'destroy-own-play': 'Destroy your own play',
}

function isVirusAbilityId(value: string): value is VirusAbilityId {
  return Object.prototype.hasOwnProperty.call(VIRUS_ABILITY_LABELS, value)
}

const VIRUS_ABILITY_DESCRIPTIONS: Record<VirusAbilityId, string> = {
  'reverse-hierarchy': 'For this trick, 0 is highest. The highest card wins and the highest value becomes the Virus-transfer target.',
  'reset-virus': 'Move one Virus in another player’s hand to the far right. Its Active or Dormant state stays the same.',
  'expose-virus': 'Move any Virus in another player’s hand to the far left. A Dormant Virus becomes Active.',
  'destroy-own-play': 'Destroy the card you play this turn so it has no effect on the trick.',
}

const DIFFICULTIES = [
  { id: 'easy', label: 'Easy', bot: 'random' },
  { id: 'normal', label: 'Normal', bot: 'strategist' },
  { id: 'hard', label: 'Hard', bot: 'quiet-streak' },
] as const
type DifficultyId = (typeof DIFFICULTIES)[number]['id']

function botNameFor(difficulty: DifficultyId): string {
  return DIFFICULTIES.find((entry) => entry.id === difficulty)?.bot ?? 'strategist'
}

const BOT_PROFILES: Record<string, string> = {
  Ada: '“Careful.”',
  Bram: '“Reckless.”',
  Cleo: '“Unreadable.”',
}
const BOT_NAMES = Object.keys(BOT_PROFILES)
const RESEARCHER_VARIANTS = ['you', 'one', 'two', 'three'] as const
type ResearcherVariant = (typeof RESEARCHER_VARIANTS)[number]

function researcherVariantFor(players: Player[], player: Player): ResearcherVariant {
  const index = Math.max(0, players.findIndex((entry) => entry.id === player.id))
  return RESEARCHER_VARIANTS[index % RESEARCHER_VARIANTS.length] ?? 'you'
}

function avatarClassFor(players: Player[], player: Player): string {
  const index = Math.max(0, players.findIndex((entry) => entry.id === player.id))
  if (index === 0) return 'avatar--you'
  const variants = ['two', 'three', 'one'] as const
  return `avatar--${variants[(index - 1) % variants.length] ?? 'one'}`
}

function ResearcherPortrait({ variant }: { variant: ResearcherVariant }) {
  const palettes: Record<ResearcherVariant, { backdrop: string; coat: string; hair: string }> = {
    you: { backdrop: '#405643', coat: '#29372c', hair: '#302920' },
    one: { backdrop: '#80503e', coat: '#41312c', hair: '#30231f' },
    two: { backdrop: '#4d6370', coat: '#29373d', hair: '#382a23' },
    three: { backdrop: '#8b7047', coat: '#3e382a', hair: '#30251f' },
  }
  const palette = palettes[variant]
  let hair: ReactNode
  let headwear: ReactNode
  let features: ReactNode

  switch (variant) {
    case 'you':
      hair = <path d="M13 22c-2-10 2-16 11-16s13 6 11 17l-4 5H17Z" fill={palette.hair} />
      headwear = (
        <g>
          <path d="M16 15 18 7h12l2 8Z" fill="#2b3129" />
          <path d="M13 15h22" />
        </g>
      )
      features = (
        <g>
          <circle cx="20" cy="24" r="3" />
          <circle cx="28" cy="24" r="3" />
          <path d="M23 24h2m-5 7c2 2 5 2 8 0" />
        </g>
      )
      break
    case 'one':
      hair = <path d="M13 22c-3-9 1-16 10-16 9 0 14 7 11 17l-2 10H16Z" fill={palette.hair} />
      headwear = (
        <g>
          <path d="M14 17c1-7 4-11 10-11s9 4 10 11c-6-3-13-3-20 0Z" fill="#d0b57e" />
          <path d="M15 17h18" />
        </g>
      )
      features = (
        <g>
          <path d="M19 24h2m8 0h2m-11 7c3 2 6 2 9 0" />
          <circle cx="24" cy="12" r="1.2" fill="#edd6a8" />
        </g>
      )
      break
    case 'two':
      hair = <path d="M14 23c-3-9 1-15 10-15s13 6 10 15l-3 7H17Z" fill={palette.hair} />
      headwear = <path d="M17 14c4-5 11-5 15 0m-15 0 2 3" />
      features = (
        <g>
          <path d="M20 24h2m6 0h2m-10 7c3-1 7-1 10 0" />
          <path d="M19 30c1-3 3-4 5-3 2-2 5-1 6 2m-6-2v3" fill={palette.hair} />
        </g>
      )
      break
    case 'three':
      hair = <path d="M12 24c-2-9 3-16 12-16s14 7 12 16l-4 7H16Z" fill={palette.hair} />
      headwear = (
        <g>
          <path d="M12 18c4-5 20-5 24 0l-2 3H14Z" fill="#d3bd8f" />
          <path d="M17 16v4m7-5v5m7-4v3" />
        </g>
      )
      features = (
        <g>
          <path d="M20 24h2m6 0h2m-10 7c3 2 7 2 10 0" />
          <circle cx="14" cy="25" r="2" fill={palette.hair} />
          <circle cx="34" cy="25" r="2" fill={palette.hair} />
        </g>
      )
  }

  const portraitFiles: Record<ResearcherVariant, string> = {
    you: './assets/portraits/you.jpg',
    one: './assets/portraits/dr_keller.jpg',
    two: './assets/portraits/dr_hart.jpg',
    three: './assets/portraits/prof_eisen.jpg',
  }
  return (
    <>
      <img
        alt=""
        aria-hidden="true"
        className="researcher-portrait-img"
        decoding="async"
        src={portraitFiles[variant]}
      />
      <svg aria-hidden="true" className="researcher-portrait" focusable="false" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="23" fill={palette.backdrop} />
      <circle cx="24" cy="24" r="19" fill="none" opacity="0.35" stroke="#f1dfb8" strokeWidth="0.7" />
      <path d="M5 49c1-10 7-15 19-15s18 5 19 15Z" fill={palette.coat} stroke="#ddc99e" strokeWidth="1" />
      <path d="m17 37 7 6 7-6m-4 0 3 8h-12l3-8" fill="#e0cfac" stroke="#302f28" strokeLinejoin="round" strokeWidth="0.9" />
      {hair}
      <path d="M16 19c0-7 3-11 8-11s8 4 8 11v8c0 6-3 10-8 10s-8-4-8-10Z" fill="#dfc49c" stroke="#382f25" strokeWidth="1" />
      <path d="M18 20c2-1 3-1 4 0m4 0c1-1 3-1 4 0m-6 2v5m-2 4c2 1 4 1 6 0" fill="none" stroke="#49382a" strokeLinecap="round" strokeWidth="0.9" />
      <g fill="none" stroke="#382f25" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1">
        {headwear}
      </g>
      <g fill="none" stroke="#382f25" strokeLinecap="round" strokeLinejoin="round" strokeWidth="0.9">
        {features}
      </g>
      <circle cx="24" cy="24" r="22.5" fill="none" stroke="#e5ce99" strokeWidth="1.2" />
    </svg>
    </>
  )
}

const THEMES = [
  { id: 'victorian', label: 'Victorian' },
  { id: 'dossier', label: 'Dossier' },
  { id: 'classic', label: 'Classic' },
] as const
type ThemeId = (typeof THEMES)[number]['id']
type SpecimenAssignments = Readonly<Record<string, SpecimenForm>>
const THEME_KEY = 'roundabout-theme'

function loadTheme(): ThemeId {
  try {
    const savedTheme = localStorage.getItem(THEME_KEY)
    return THEMES.find((entry) => entry.id === savedTheme)?.id ?? 'dossier'
  } catch {
    return 'dossier'
  }
}

function isSpecimenForm(value: string | undefined): value is SpecimenForm {
  return value !== undefined && SPECIMENS.some((specimen) => specimen.id === value)
}

function specimenAssignmentsForSave(save: MatchSave): Record<string, SpecimenForm> {
  const savedAssignments = save.specimenAssignments ?? {}
  const virusIds = save.game.players.flatMap((player) =>
    save.game.hands[player.id]
      .filter((item): item is VirusCard => item.kind === 'virus')
      .map((virus) => virus.id),
  )
  return Object.fromEntries(virusIds.map((id) => {
    const form = savedAssignments[id]
    return [id, isSpecimenForm(form) ? form : specimenFormForId(id)]
  }))
}

function saveNoticeFor(result: SaveReadResult): string | null {
  if (result.status === 'invalid') {
    return 'The saved match could not be read. Starting a new match will replace it.'
  }
  if (result.status === 'unavailable') {
    return 'Match saving is unavailable here; progress may not survive closing the game.'
  }
  return null
}

function makePlayers(humanName: string): Player[] {
  return [
    { id: HUMAN_ID, name: humanName.trim() || 'You' },
    ...BOT_NAMES.map((name, index) => ({ id: `player-${index + 2}`, name })),
  ]
}

function App() {
  const gamepadConnected = useGamepadNavigation()
  const [humanName, setHumanName] = useState('')
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal')
  const [virusMovementMode, setVirusMovementMode] = useState<VirusMovementMode>('all')
  const [destroyCardMode, setDestroyCardMode] = useState(false)
  const [virusAbilitiesEnabled, setVirusAbilitiesEnabled] = useState(false)
  const [debugVirusAbility, setDebugVirusAbility] = useState<VirusAbilityId | null>(null)
  const [game, setGame] = useState<GameState | null>(null)
  const [replayHistory, setReplayHistory] = useState<ReplayHistory | null>(null)
  const [replayIndex, setReplayIndex] = useState<number | null>(null)
  const [replayPlaying, setReplayPlaying] = useState(false)
  const [seenTrick, setSeenTrick] = useState(0)
  const [logOpen, setLogOpen] = useState(true)
  const [theme, setTheme] = useState<ThemeId>(loadTheme)
  const [specimenAssignments, setSpecimenAssignments] = useState<Record<string, SpecimenForm>>({})
  const [saveState, setSaveState] = useState<SaveReadResult>(readMatchSave)
  const [juiceBolt, setJuiceBolt] = useState<{ color: string; key: number } | null>(null)
  const [juiceShake, setJuiceShake] = useState(false)
  const juiceTimerRef = useRef<number | null>(null)

  function triggerJuiceBurst(color: 'green' | 'yellow' | 'blue' | 'pink' | 'red', shake = false) {
    setJuiceBolt({ color, key: Date.now() })
    if (shake) {
      setJuiceShake(true)
      window.setTimeout(() => setJuiceShake(false), 450)
    }
    if (juiceTimerRef.current !== null) window.clearTimeout(juiceTimerRef.current)
    juiceTimerRef.current = window.setTimeout(() => setJuiceBolt(null), 680)
  }


  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Storage can be blocked inside embedded frames; the theme just won't persist.
    }
  }, [theme])

  useEffect(() => {
    if (!game) return
    const result = writeMatchSave({
      game,
      seenTrick,
      difficulty,
      specimenAssignments,
      ...(replayHistory ? { replayHistory } : {}),
    })
    if (result.status === 'unavailable' || saveState.status !== 'saved') {
      // Sync the resume UI with storage and surface write failures immediately.
      // eslint-disable-next-line react/set-state-in-effect
      setSaveState(result)
    }
  }, [game, seenTrick, difficulty, specimenAssignments, replayHistory, saveState.status])

  function startGame() {
    setSeenTrick(0)
    setReplayIndex(null)
    setReplayPlaying(false)
    const newGame = createNewGame(makePlayers(humanName), Math.random, {
      virusMovementMode,
      destroyCardMode,
      virusAbilitiesEnabled: virusAbilitiesEnabled || debugVirusAbility !== null,
      debugVirusAbility,
    })
    const virusIds = newGame.players.flatMap((player) =>
      newGame.hands[player.id]
        .filter((item): item is VirusCard => item.kind === 'virus')
        .map((virus) => virus.id),
    )
    setSpecimenAssignments(createSpecimenAssignments(virusIds))
    playCardDeal()
    setReplayHistory(createReplayHistory(newGame))
    setGame(newGame)
  }

  function resumeSavedGame() {
    if (saveState.status !== 'saved') return
    const { save } = saveState
    setHumanName(save.game.players.find((player) => player.id === HUMAN_ID)?.name ?? '')
    setDifficulty(save.difficulty)
    setVirusMovementMode(save.game.virusMovementMode)
    setDestroyCardMode(save.game.destroyCardMode)
    setVirusAbilitiesEnabled(save.game.virusAbilitiesEnabled)
    setDebugVirusAbility(save.game.debugVirusAbility)
    setSeenTrick(save.seenTrick)
    setSpecimenAssignments(specimenAssignmentsForSave(save))
    setReplayHistory(save.replayHistory ?? createReplayHistory(save.game, 'Saved game checkpoint'))
    setReplayIndex(null)
    setReplayPlaying(false)
    setGame(save.game)
  }

  function recordGameStates(states: Array<{ game: GameState; label: string }>) {
    const last = states.at(-1)
    if (!last) throw new Error('A replay transition must include its resulting game state.')
    const prev = game
    const next = last.game
    if (prev && next.totalTricksPlayed > prev.totalTricksPlayed && next.lastOutcome) {
      const outcome = next.lastOutcome
      if (outcome.canceled) playTrickCancel()
      else playTrickWin()
      if (outcome.virusEvents.length > 0) {
        const firstEv = outcome.virusEvents[0]
        const form = specimenFormFor(firstEv.virusId, specimenAssignments)
        const boltColor: Record<SpecimenForm, 'green' | 'yellow' | 'blue' | 'pink' | 'red'> = {
          asymmetrical: 'green',
          round: 'yellow',
          flowing: 'blue',
          curled: 'pink',
          lobed: 'red',
        }
        if (firstEv.type === 'expose') {
          playVirusExpose()
          triggerJuiceBurst(boltColor[form] ?? 'green', true)
        } else if (firstEv.type === 'transfer') {
          playVirusTransfer()
          triggerJuiceBurst(boltColor[form] ?? 'green', false)
        } else if (firstEv.type === 'reset') {
          playVirusReset()
          triggerJuiceBurst(boltColor[form] ?? 'red', true)
        } else {
          playVirusMove()
        }
      }
      if (next.phase === 'round-complete' || next.phase === 'game-over') {
        playRoundComplete()
      }
    } else if (prev && next.trick.length > prev.trick.length) {
      playCardSnap()
    } else if (prev && last.label.toLowerCase().includes('destroy')) {
      playDestroyCard()
      triggerJuiceBurst('red', true)
    }
    setGame(last.game)
    setReplayHistory((history) => states.reduce(
      (nextHistory, state) => nextHistory
        ? appendReplayFrame(nextHistory, state.game, state.label)
        : createReplayHistory(state.game),
      history,
    ))
  }

  function recordGameState(next: GameState, label: string) {
    recordGameStates([{ game: next, label }])
  }

  function returnToSetup() {
    playBrassClick()
    setSaveState(readMatchSave())
    setReplayIndex(null)
    setReplayPlaying(false)
    setGame(null)
  }

  useEffect(() => {
    if (!game || replayIndex !== null || game.totalTricksPlayed > seenTrick) return
    const { phase, currentPlayerId } = game
    const isBot = currentPlayerId !== HUMAN_ID
    const bot = getBot(botNameFor(difficulty))
    let advance: (() => Array<{ game: GameState; label: string }>) | null = null
    let delay = 0
    let recordTransitions = true

    if (phase === 'handoff') {
      advance = () => [{ game: revealTurn(game), label: 'Turn revealed' }]
      recordTransitions = false
    } else if (phase === 'joker-handoff') {
      advance = () => [{ game: revealJokerChoice(game), label: 'Joker choice revealed' }]
      recordTransitions = false
    } else if (phase === 'playing' && isBot) {
      delay = BOT_DELAY_MS
      advance = () => {
        let state = game
        const transitions: Array<{ game: GameState; label: string }> = []
        const hasJoker = state.hands[currentPlayerId].some((item) => item.kind === 'joker')
        if (hasJoker && !state.jokerSideLockedByPlayer[currentPlayerId]) {
          const context = { state, playerId: currentPlayerId, random: Math.random }
          const side = bot.chooseJokerSide(context)
          state = setJokerSide(state, side)
          transitions.push({ game: state, label: `${findPlayer(state.players, currentPlayerId).name} positioned a Joker ${side}` })
        }
        if (canUseVirusAbility(state, currentPlayerId)) {
          const abilityContext = { state, playerId: currentPlayerId, random: Math.random }
          const decision = bot.chooseVirusAbility(abilityContext, getVirusAbilityTargets(state))
          if (decision.use) {
            state = activateVirusAbility(state, decision.targetVirusId)
            transitions.push({ game: state, label: `${findPlayer(state.players, currentPlayerId).name} used a Virus ability` })
          }
        }
        const context = { state, playerId: currentPlayerId, random: Math.random }
        const legal = getPlayableCards(state, currentPlayerId)
        const card = bot.chooseCard({ ...context, state }, legal)
        state = playCard(state, card.id)
        transitions.push({ game: state, label: `${findPlayer(state.players, currentPlayerId).name} played ${card.kind === 'number' ? card.value : card.kind}` })
        return transitions
      }
    } else if (phase === 'destroy-choice' && isBot) {
      delay = BOT_DELAY_MS
      advance = () => {
        const target = bot.chooseDestroyTarget(
          { state: game, playerId: currentPlayerId, random: Math.random },
          getDestroyTargets(game),
        )
        return [{
          game: chooseDestroyTarget(game, target.card.id),
          label: `${findPlayer(game.players, currentPlayerId).name} selected a Destroy target`,
        }]
      }
    } else if (phase === 'joker-choice' && isBot) {
      delay = BOT_DELAY_MS
      advance = () => {
        const value = bot.chooseJokerCopy(
          { state: game, playerId: currentPlayerId, random: Math.random },
          getJokerCopyTargets(game),
        )
        return [{
          game: chooseJokerCopy(game, value),
          label: `${findPlayer(game.players, currentPlayerId).name} chose Joker copy ${value}`,
        }]
      }
    }
    if (!advance) return

    const run = advance
    const timer = window.setTimeout(() => {
      const transitions = run()
      if (recordTransitions) recordGameStates(transitions)
      else setGame(transitions.at(-1)?.game ?? game)
    }, delay)
    return () => window.clearTimeout(timer)
  }, [game, seenTrick, difficulty, replayIndex])

  useEffect(() => {
    if (!replayHistory || replayIndex === null || !replayPlaying) return
    if (replayIndex >= replayHistory.frames.length - 1) return

    const timer = window.setTimeout(() => {
      const nextIndex = replayIndex + 1
      setReplayIndex(nextIndex)
      if (nextIndex >= replayHistory.frames.length - 1) setReplayPlaying(false)
    }, 650)
    return () => window.clearTimeout(timer)
  }, [replayHistory, replayIndex, replayPlaying])

  if (!game) {
    return (
      <SetupScreen
        difficulty={difficulty}
        destroyCardMode={destroyCardMode}
        virusAbilitiesEnabled={virusAbilitiesEnabled || debugVirusAbility !== null}
        debugVirusAbility={debugVirusAbility}
        gamepadConnected={gamepadConnected}
        humanName={humanName}
        virusMovementMode={virusMovementMode}
        onChangeDifficulty={setDifficulty}
        onChangeDestroyCardMode={setDestroyCardMode}
        onChangeVirusAbilitiesEnabled={(enabled) => {
          setVirusAbilitiesEnabled(enabled)
          if (!enabled) setDebugVirusAbility(null)
        }}
        onChangeDebugVirusAbility={setDebugVirusAbility}
        onChangeVirusMovementMode={setVirusMovementMode}
        onChangeName={setHumanName}
        onChangeTheme={setTheme}
        onStart={startGame}
        onResume={resumeSavedGame}
        resumeAvailable={saveState.status === 'saved'}
        saveNotice={saveNoticeFor(saveState)}
        theme={theme}
      />
    )
  }

  const isReplay = replayIndex !== null && replayHistory !== null
  const displayedGame = isReplay && replayHistory
    ? gameAtReplayFrame(replayHistory, replayIndex)
    : game
  const pendingOutcome = !isReplay && game.lastOutcome && game.totalTricksPlayed > seenTrick
    ? game.lastOutcome
    : null

  if (!isReplay && !pendingOutcome && game.phase === 'round-complete') {
    return (
      <>
        <RoundCompleteScreen
          game={game}
          gamepadConnected={gamepadConnected}
          onEditPlayers={returnToSetup}
          onNextRound={() => recordGameState(startNextRound(game), `Round ${game.roundNumber + 1} began`)}
          onReplay={() => {
            setReplayIndex((replayHistory?.frames.length ?? 1) - 1)
            setReplayPlaying(false)
          }}
          onDebugVirusAbilityChange={(ability) => setGame(updateDebugVirusAbility(game, ability))}
        />
        <SaveWarning message={saveNoticeFor(saveState)} />
      </>
    )
  }

  if (!isReplay && !pendingOutcome && game.phase === 'game-over') {
    return (
      <>
        <GameOverScreen
          game={game}
          gamepadConnected={gamepadConnected}
          logOpen={logOpen}
          onNewGame={returnToSetup}
          onToggleLog={() => setLogOpen((open) => !open)}
          onReplay={() => {
            setReplayIndex((replayHistory?.frames.length ?? 1) - 1)
            setReplayPlaying(false)
          }}
        />
        <SaveWarning message={saveNoticeFor(saveState)} />
      </>
    )
  }

  const isMyTurn = !isReplay && !pendingOutcome && game.phase === 'playing' && game.currentPlayerId === HUMAN_ID
  const legalCardIds = new Set(
    isMyTurn ? getPlayableCards(displayedGame, HUMAN_ID).map((card) => card.id) : [],
  )

  return (
    <div className={`app-shell${juiceShake ? ' is-juice-shake' : ''}`}>
      {juiceBolt && (
        <div aria-hidden="true" className="juice-lightning-burst" key={juiceBolt.key}>
          <div className="juice-lightning-sprite" data-color={juiceBolt.color} />
        </div>
      )}
      <GameScreen
        game={displayedGame}
        gamepadConnected={gamepadConnected}
        isMyTurn={isMyTurn}
        theme={theme}
        choosingDestroy={!isReplay && !pendingOutcome && displayedGame.phase === 'destroy-choice' && displayedGame.currentPlayerId === HUMAN_ID}
        onChooseJoker={(value) => recordGameState(chooseJokerCopy(game, value), `${findPlayer(game.players, game.currentPlayerId).name} chose Joker copy ${value}`)}
        onChooseDestroy={(cardId) => recordGameState(chooseDestroyTarget(game, cardId), `${findPlayer(game.players, game.currentPlayerId).name} selected a Destroy target`)}
        onContinue={() => setSeenTrick(game.totalTricksPlayed)}
        choosingJoker={!isReplay && !pendingOutcome && displayedGame.phase === 'joker-choice' && displayedGame.currentPlayerId === HUMAN_ID}
        pendingOutcome={pendingOutcome}
        legalCardIds={legalCardIds}
        logOpen={logOpen}
        onToggleLog={() => setLogOpen((open) => !open)}
        onEditPlayers={returnToSetup}
        onPlayCard={(cardId) => {
          const card = game.hands[HUMAN_ID].find((item) => item.id === cardId)
          if (!card || card.kind === 'virus') throw new Error(`Unknown playable card: ${cardId}`)
          const label = `${findPlayer(game.players, HUMAN_ID).name} played ${card.kind === 'number' ? card.value : card.kind}`
          recordGameState(playCard(game, cardId), label)
        }}
        onUseVirusAbility={(targetVirusId) => recordGameState(
          activateVirusAbility(game, targetVirusId),
          `${findPlayer(game.players, HUMAN_ID).name} used a Virus ability`,
        )}
        onSetJokerSide={(side) => recordGameState(setJokerSide(game, side), `Joker positioned ${side}`)}
        player={findPlayer(displayedGame.players, HUMAN_ID)}
        specimenAssignments={specimenAssignments}
        replayMode={isReplay}
        replayIndex={replayIndex ?? 0}
        replayFrameCount={replayHistory?.frames.length ?? 0}
        replayLabel={isReplay ? replayHistory?.frames[replayIndex]?.label ?? '' : ''}
        replayPlaying={replayPlaying}
        onOpenReplay={() => {
          setReplayIndex((replayHistory?.frames.length ?? 1) - 1)
          setReplayPlaying(false)
        }}
        onCloseReplay={() => {
          setReplayIndex(null)
          setReplayPlaying(false)
        }}
        onReplayStep={(index) => {
          setReplayPlaying(false)
          setReplayIndex(index)
        }}
        onToggleReplayPlay={() => {
          if (replayIndex !== null && replayHistory && replayIndex >= replayHistory.frames.length - 1) {
            setReplayIndex(0)
          }
          setReplayPlaying((playing) => !playing)
        }}
      />
      <SaveWarning message={saveNoticeFor(saveState)} />
    </div>
  )
}

function SaveWarning({ message }: { message: string | null }) {
  if (!message) return null
  return <p className="save-notice save-notice--warning" role="alert">{message}</p>
}

function findPlayer(players: readonly Player[], playerId: PlayerId): Player {
  const player = players.find((candidate) => candidate.id === playerId)
  if (!player) throw new Error(`Unknown player: ${playerId}`)
  return player
}

function specimenFormFor(id: string, assignments: SpecimenAssignments): SpecimenForm {
  return assignments[id] ?? specimenFormForId(id)
}

interface SetupScreenProps {
  humanName: string
  gamepadConnected: boolean
  difficulty: DifficultyId
  virusMovementMode: VirusMovementMode
  destroyCardMode: boolean
  virusAbilitiesEnabled: boolean
  debugVirusAbility: VirusAbilityId | null
  theme: ThemeId
  onChangeTheme: (theme: ThemeId) => void
  onChangeName: (name: string) => void
  onChangeDifficulty: (difficulty: DifficultyId) => void
  onChangeVirusMovementMode: (mode: VirusMovementMode) => void
  onChangeDestroyCardMode: (enabled: boolean) => void
  onChangeVirusAbilitiesEnabled: (enabled: boolean) => void
  onChangeDebugVirusAbility: (ability: VirusAbilityId | null) => void
  onStart: () => void
  onResume: () => void
  resumeAvailable: boolean
  saveNotice: string | null
}

function SetupScreen({
  humanName,
  gamepadConnected,
  difficulty,
  virusMovementMode,
  destroyCardMode,
  virusAbilitiesEnabled,
  debugVirusAbility,
  theme,
  onChangeTheme,
  onChangeName,
  onChangeDifficulty,
  onChangeVirusMovementMode,
  onChangeDestroyCardMode,
  onChangeVirusAbilitiesEnabled,
  onChangeDebugVirusAbility,
  onStart,
  onResume,
  resumeAvailable,
  saveNotice,
}: SetupScreenProps) {
  return (
    <main className="setup-shell">
      <Header gamepadConnected={gamepadConnected} />
      <section className="setup-content">
        <div className="eyebrow"><span className="eyebrow-dot" /> YOU VS THREE BOTS</div>
        <h1>The table<br />is yours.</h1>
        <p className="setup-intro">
          Take a seat against three bots. Collect Viruses or shed them, and win tricks.
        </p>

        {resumeAvailable && (
          <aside className="saved-match-panel" aria-label="Saved match">
            <div>
              <strong>Match saved</strong>
              <span>Pick up where you left off.</span>
            </div>
            <button className="resume-button" onClick={onResume} type="button">
              Resume match
            </button>
          </aside>
        )}
        {saveNotice && <p className="save-notice" role="status">{saveNotice}</p>}

        <section className="setup-card" aria-labelledby="setup-title">
          <div className="setup-card-heading">
            <div>
              <span className="section-kicker">01 / YOUR SEAT</span>
              <h2 id="setup-title">Ready to play?</h2>
            </div>
            <span className="player-count">4 players</span>
          </div>

          <div className="player-fields">
            <label className="player-field">
              <span className="player-number player-number--0">01</span>
              <span className="sr-only">Your name</span>
              <input
                autoComplete="off"
                maxLength={24}
                onChange={(event) => onChangeName(event.target.value)}
                placeholder="You"
                value={humanName}
              />
              <span className="player-field-hint">YOU</span>
            </label>
            {BOT_NAMES.map((name, index) => (
              <div className="player-field" key={name}>
                <span className={`player-number player-number--${index + 1}`}>
                  {String(index + 2).padStart(2, '0')}
                </span>
                <span>{name} <small className="bot-quip">{BOT_PROFILES[name]}</small></span>
                <span className="player-field-hint">BOT</span>
              </div>
            ))}
          </div>

          <div className="joker-position-control" role="group" aria-label="Bot difficulty">
            <span>Bot difficulty</span>
            {DIFFICULTIES.map((entry) => (
              <button
                aria-pressed={difficulty === entry.id}
                className={difficulty === entry.id ? 'is-selected' : ''}
                key={entry.id}
                onClick={() => onChangeDifficulty(entry.id)}
                type="button"
              >
                {entry.label}
              </button>
            ))}
          </div>

          <div className="joker-position-control" role="group" aria-label="Theme">
            <span>Theme</span>
            {THEMES.map((entry) => (
              <button
                aria-pressed={theme === entry.id}
                className={theme === entry.id ? 'is-selected' : ''}
                key={entry.id}
                onClick={() => onChangeTheme(entry.id)}
                type="button"
              >
                {entry.label}
              </button>
            ))}
          </div>

          <div className="movement-setting">
            <div className="joker-position-control" role="group" aria-label="Virus movement">
              <span>Virus movement</span>
              <button
                aria-pressed={virusMovementMode === 'all'}
                className={virusMovementMode === 'all' ? 'is-selected' : ''}
                onClick={() => onChangeVirusMovementMode('all')}
                type="button"
              >
                All eligible
              </button>
              <button
                aria-pressed={virusMovementMode === 'one'}
                className={virusMovementMode === 'one' ? 'is-selected' : ''}
                onClick={() => onChangeVirusMovementMode('one')}
                type="button"
              >
                One
              </button>
            </div>
            <p>All eligible Viruses move together; One moves the leftmost Virus.</p>
          </div>

          <div className="movement-setting">
            <div className="joker-position-control" role="group" aria-label="Destroy card mode">
              <span>Destroy card</span>
              <button
                aria-pressed={!destroyCardMode}
                className={!destroyCardMode ? 'is-selected' : ''}
                onClick={() => onChangeDestroyCardMode(false)}
                type="button"
              >
                Off
              </button>
              <button
                aria-pressed={destroyCardMode}
                className={destroyCardMode ? 'is-selected' : ''}
                onClick={() => onChangeDestroyCardMode(true)}
                type="button"
              >
                On
              </button>
            </div>
            <p>Replaces one 0 with a card that removes an opponent’s play from a trick.</p>
          </div>

          <div className="movement-setting">
            <div className="joker-position-control" role="group" aria-label="Virus abilities mode">
              <span>Virus abilities</span>
              <button
                aria-pressed={!virusAbilitiesEnabled}
                className={!virusAbilitiesEnabled ? 'is-selected' : ''}
                onClick={() => onChangeVirusAbilitiesEnabled(false)}
                type="button"
              >
                Off
              </button>
              <button
                aria-pressed={virusAbilitiesEnabled}
                className={virusAbilitiesEnabled ? 'is-selected' : ''}
                onClick={() => onChangeVirusAbilitiesEnabled(true)}
                type="button"
              >
                On
              </button>
            </div>
            <p>Each round shares one randomly selected Virus ability. Using it turns your leftmost Active Virus Dormant.</p>
          </div>

          <div className="movement-setting">
            <label className="debug-ability-control">
              <span>Debug ability</span>
              <select
                onChange={(event) => {
                  const value = event.target.value
                  onChangeDebugVirusAbility(value === 'random' || !isVirusAbilityId(value) ? null : value)
                }}
                value={debugVirusAbility ?? 'random'}
              >
                <option value="random">Random (normal)</option>
                {Object.entries(VIRUS_ABILITY_LABELS).map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </select>
            </label>
            <p>Fix the shared ability instead of choosing randomly. This enables Virus Abilities.</p>
          </div>

          <button className="primary-button" onClick={onStart} type="button">
            {resumeAvailable ? 'Start a new match' : 'Deal the cards'} <span aria-hidden="true">↗</span>
          </button>
          <p className="setup-footnote">
            {resumeAvailable
              ? 'Starting a new match replaces the saved match.'
              : 'The deck is shuffled. You lead the first trick.'}
          </p>
        </section>

        <div className="setup-bottom-note">
          <span className="tiny-suit" aria-hidden="true">✳</span>
          <span>4 players&nbsp; · &nbsp;Solo vs bots&nbsp; · &nbsp;No account needed</span>
        </div>
        <RulesSection destroyCardMode={destroyCardMode} virusAbilitiesEnabled={virusAbilitiesEnabled} virusMovementMode={virusMovementMode} />
      </section>
    </main>
  )
}

function Header({ gamepadConnected }: { gamepadConnected: boolean }) {
  return (
    <header className="topbar">
      <a className="brand" href="#" aria-label="R.E.S.E.T. Protocol home">
        <span className="brand-mark" aria-hidden="true">
          <span className="brand-mark-biohazard">☣</span>
          <span className="brand-mark-letter">R</span>
        </span>
        <span>R.E.S.E.T. Protocol</span>
      </a>
      <span className="topbar-note">
        {gamepadConnected
          ? 'Controller ready · D-pad or left stick to navigate · A to select'
          : 'A table for good company'}
      </span>
    </header>
  )
}

interface GameScreenProps {
  game: GameState
  gamepadConnected: boolean
  player: Player
  theme: ThemeId
  specimenAssignments: SpecimenAssignments
  isMyTurn: boolean
  pendingOutcome: TrickOutcome | null
  onContinue: () => void
  choosingJoker: boolean
  choosingDestroy: boolean
  onChooseJoker: (value: number) => void
  onChooseDestroy: (cardId: string) => void
  legalCardIds: Set<string>
  logOpen: boolean
  onToggleLog: () => void
  onEditPlayers: () => void
  onPlayCard: (cardId: string) => void
  onUseVirusAbility: (targetVirusId?: string) => void
  onSetJokerSide: (side: 'left' | 'right') => void
  replayMode: boolean
  replayIndex: number
  replayFrameCount: number
  replayLabel: string
  replayPlaying: boolean
  onOpenReplay: () => void
  onCloseReplay: () => void
  onReplayStep: (index: number) => void
  onToggleReplayPlay: () => void
}

function GameScreen({
  game,
  gamepadConnected,
  player,
  theme,
  specimenAssignments,
  isMyTurn,
  pendingOutcome,
  onContinue,
  choosingJoker,
  choosingDestroy,
  onChooseJoker,
  onChooseDestroy,
  legalCardIds,
  logOpen,
  onToggleLog,
  onEditPlayers,
  onPlayCard,
  onUseVirusAbility,
  onSetJokerSide,
  replayMode,
  replayIndex,
  replayFrameCount,
  replayLabel,
  replayPlaying,
  onOpenReplay,
  onCloseReplay,
  onReplayStep,
  onToggleReplayPlay,
}: GameScreenProps) {
  const hand = game.hands[player.id]
  const abilityTargets = getVirusAbilityTargets(game)
  const mayUseAbility = canUseVirusAbility(game, player.id)
  const roundAbility = game.roundVirusAbility
  const avatarVariant = researcherVariantFor(game.players, player)
  const hasPositionedSpecial = hand.some((item) =>
    item.kind === 'joker' || item.kind === 'destroy',
  )
  const opponentPlayers = game.players.filter((other) => other.id !== player.id)
  const trick = game.trick.length > 0 ? game.trick : game.lastTrick
  const trickLabel = game.trick.length > 0 ? 'THIS TRICK' : 'LAST TRICK'
  const trickNumber = Math.min(game.tricksPlayedThisRound + 1, game.roundTrickLimit)
  const playedPlayerIds = new Set(game.trick.map((play) => play.playerId))
  const isDealing = game.phase === 'playing' && game.tricksPlayedThisRound === 0 && game.trick.length === 0

  return (
    <main className={`game-shell${isDealing ? ' game-shell--dealing' : ''}${pendingOutcome ? ' game-shell--resolving' : ''}`}>
      <GameHeader
        gamepadConnected={gamepadConnected}
        players={game.players.length}
        onEditPlayers={onEditPlayers}
      />
      <GameLayout
        game={game}
        isVictorian={theme === 'victorian'}
        logOpen={logOpen}
        onToggleLog={onToggleLog}
        specimenAssignments={specimenAssignments}
      >
        <div className="game-title-row">
          <div>
            <div className="eyebrow"><span className="eyebrow-dot" /> ROUND {game.roundNumber}{pendingOutcome ? ` · TRICK ${game.tricksPlayedThisRound} COMPLETE` : ''}</div>
            <h1>
              {replayMode
                ? replayLabel
                : pendingOutcome
                ? resultHeadline(game, pendingOutcome)
                : choosingDestroy
                  ? 'Choose a card to destroy.'
                  : choosingJoker
                    ? 'Choose your copy.'
                    : isMyTurn ? 'Play your card.' : 'Bots are playing.'}
            </h1>
          </div>
          <div className="game-title-actions">
            <div className="round-status-card">
              <span className="section-kicker">TRICK</span>
              <strong>{trickNumber} <span>/ {game.roundTrickLimit}</span></strong>
              <small>{game.totalTricksPlayed} total played</small>
            </div>
            {!replayMode && (
              <button className="text-button replay-open-button" onClick={onOpenReplay} type="button">
                Replay match
              </button>
            )}
          </div>
        </div>

        {replayMode && (
          <ReplayControls
            game={game}
            index={replayIndex}
            frameCount={replayFrameCount}
            isPlaying={replayPlaying}
            onClose={onCloseReplay}
            onSeek={onReplayStep}
            onTogglePlay={onToggleReplayPlay}
          />
        )}

        <section className="opponents-row" aria-label="Opponents">
          {opponentPlayers.map((opponent) => (
            <OpponentSeat
              game={game}
              key={opponent.id}
              specimenAssignments={specimenAssignments}
              player={opponent}
              isLeading={game.leaderPlayerId === opponent.id}
              hasPlayed={playedPlayerIds.has(opponent.id)}
              isCurrentTurn={theme === 'victorian' && !pendingOutcome && game.currentPlayerId === opponent.id}
            />
          ))}
        </section>

        <section className="table-surface game-table-surface" aria-label="Game table">
          <div className="felt-grain" aria-hidden="true" />
          {pendingOutcome?.winnerId && (
            <TrickLightning players={game.players} winnerId={pendingOutcome.winnerId} />
          )}
          <TrickCenter
            game={game}
            trick={trick}
            label={trickLabel}
            outcome={game.trick.length === 0 ? game.lastOutcome : null}
          />
        </section>

        {pendingOutcome && (
          <button className="primary-button continue-button" onClick={onContinue} type="button">
            Continue<span aria-hidden="true">→</span>
          </button>
        )}

        {game.lastOutcome && game.trick.length === 0 && (
          <TrickResult game={game} />
        )}

        {pendingOutcome ? (
          <TrickResultPanel
            game={game}
            outcome={pendingOutcome}
            specimenAssignments={specimenAssignments}
          />
        ) : choosingDestroy ? (
          <section className="hand-section joker-choice-panel destroy-choice-panel" aria-label="Destroy card choice">
            <p className="hand-note">Remove one opponent’s number card or Joker from this trick before it resolves.</p>
            <div className="joker-targets">
              {getDestroyTargets(game).map((play) => {
                const opponent = findPlayer(game.players, play.playerId)
                const cardLabel = play.card.kind === 'number' ? String(play.card.value) : 'Joker'
                return (
                  <button
                    aria-label={`Destroy ${opponent.name}'s ${cardLabel}`}
                    className="joker-target destroy-target"
                    key={play.card.id}
                    onClick={() => onChooseDestroy(play.card.id)}
                    type="button"
                  >
                    <span>{play.card.kind === 'number' ? play.card.value : 'J'}</span>
                    <small>{opponent.name}</small>
                  </button>
                )
              })}
            </div>
          </section>
        ) : choosingJoker ? (
          <section className="hand-section joker-choice-panel" aria-label="Joker choice">
            <p className="hand-note">Your Joker copies one number card in the trick.</p>
            <div className="joker-targets">
              {getJokerCopyTargets(game).map((value) => (
                <button className="joker-target" key={value} onClick={() => onChooseJoker(value)} type="button">
                  <span>{value}</span><small>Copy {value}</small>
                </button>
              ))}
            </div>
          </section>
        ) : (
        <section
          className={`hand-section active-hand-section${theme === 'victorian' && !pendingOutcome && game.currentPlayerId === player.id ? ' is-current-turn' : ''}`}
          aria-labelledby="hand-heading"
        >
          <div className="hand-header-row">
            <div className="hand-player">
              <div className="avatar-wrap">
                <div className={`avatar ${avatarClassFor(game.players, player)}`} aria-hidden="true">
                  <span className="avatar-initial">{player.name.trim().charAt(0).toUpperCase()}</span>
                  <ResearcherPortrait variant={avatarVariant} />
                </div>
                {game.leaderPlayerId === player.id && <LeadMarker playerName={player.name} />}
              </div>
              <div>
                <span className="hand-kicker">{isMyTurn ? 'YOUR TURN' : 'YOUR HAND'}</span>
                <h2 id="hand-heading">{player.name} <span>(you)</span></h2>
              </div>
            </div>
            <div className="hand-stats">
              <span><strong>{game.trickWins[player.id] ?? 0}</strong> tricks</span>
              <span><strong>{hand.filter((item) => item.kind === 'virus').length}</strong> viruses</span>
              <QuietStreakStat streak={game.quietTrickStreaks[player.id] ?? 0} />
            </div>
            <div className="hand-status"><span /> {replayMode
              ? `Replay state · ${findPlayer(game.players, game.currentPlayerId).name} next`
              : isMyTurn ? 'Choose a card to play' : `${findPlayer(game.players, game.currentPlayerId).name} is thinking…`}</div>
          </div>

          {game.virusAbilitiesEnabled && roundAbility && (
            <section className="virus-ability-panel" aria-label="Round Virus ability">
              <span className="section-kicker">SHARED ROUND ABILITY</span>
              <h3>{VIRUS_ABILITY_LABELS[roundAbility]}</h3>
              <p>{VIRUS_ABILITY_DESCRIPTIONS[roundAbility]}</p>
              <p className="hand-note">Use once on your turn per trick if you have an Active Virus. The leftmost Active Virus becomes Dormant in place.</p>
              {game.pendingAbilityDestroyPlayerId === player.id && (
                <p className="hand-note">Your card this turn will be destroyed when you play it.</p>
              )}
              {isMyTurn && (
                mayUseAbility
                  ? roundAbility === 'reset-virus' || roundAbility === 'expose-virus'
                    ? (
                      <div className="joker-targets" aria-label="Choose an opponent Virus">
                        {abilityTargets.map((virus) => {
                          const owner = findPlayer(game.players, virus.ownerId)
                          const status = virus.active ? 'Active' : 'Dormant'
                          return (
                            <button
                              aria-label={`${VIRUS_ABILITY_LABELS[roundAbility]}: ${owner.name}'s ${status} Virus`}
                              className="joker-target destroy-target"
                              key={virus.id}
                              onClick={() => onUseVirusAbility(virus.id)}
                              type="button"
                            >
                              <span>{status === 'Active' ? 'A' : 'D'}</span>
                              <small>{owner.name}</small>
                            </button>
                          )
                        })}
                        {abilityTargets.length === 0 && <p className="hand-note">No opponent Viruses to target.</p>}
                      </div>
                    )
                    : (
                      <button className="virus-ability-use" onClick={() => onUseVirusAbility()} type="button">
                        Use ability
                      </button>
                    )
                  : (
                    <p className="hand-note">
                      {game.abilityUsedPlayerIds.includes(player.id)
                        ? 'You already used this ability this trick.'
                        : 'You need an Active Virus to use this ability.'}
                    </p>
                  )
              )}
            </section>
          )}

          {isMyTurn && hasPositionedSpecial && !game.jokerSideLockedByPlayer[player.id] && (
            <div
              className="joker-position-control"
              role="group"
              aria-label={game.destroyCardMode ? 'Special card hand position' : 'Joker hand position'}
            >
              <span>{game.destroyCardMode ? 'Special card position' : 'Joker position'}</span>
              <button
                aria-pressed={game.jokerSideByPlayer[player.id] === 'left'}
                className={game.jokerSideByPlayer[player.id] === 'left' ? 'is-selected' : ''}
                onClick={() => onSetJokerSide('left')}
                type="button"
              >
                Left
              </button>
              <button
                aria-pressed={game.jokerSideByPlayer[player.id] === 'right'}
                className={game.jokerSideByPlayer[player.id] === 'right' ? 'is-selected' : ''}
                onClick={() => onSetJokerSide('right')}
                type="button"
              >
                Right
              </button>
            </div>
          )}

          <div className="game-hand" aria-label={`${player.name}'s hand`}>
            <span className="exposure-line" aria-hidden="true">Exposure line</span>
            {hand.map((item) =>
              item.kind === 'virus' ? (
                <VirusCardView
                  item={item}
                  key={item.id}
                  form={specimenFormFor(item.id, specimenAssignments)}
                />
              ) : (
                <HandCard
                  card={item}
                  disabled={!legalCardIds.has(item.id)}
                  key={item.id}
                  onClick={() => onPlayCard(item.id)}
                />
              ),
            )}
          </div>
          <p className="hand-note">
            {!isMyTurn || legalCardIds.size === hand.filter((item) => item.kind !== 'virus').length
              ? 'Number cards ascend from left to right. Viruses move left when you win.'
              : 'Play the cards between your Virus cards first.'}
          </p>
        </section>
        )}
      </GameLayout>
      <RulesSection destroyCardMode={game.destroyCardMode} virusAbilitiesEnabled={game.virusAbilitiesEnabled} virusMovementMode={game.virusMovementMode} />
    </main>
  )
}

function ReplayControls({
  game,
  index,
  frameCount,
  isPlaying,
  onClose,
  onSeek,
  onTogglePlay,
}: {
  game: GameState
  index: number
  frameCount: number
  isPlaying: boolean
  onClose: () => void
  onSeek: (index: number) => void
  onTogglePlay: () => void
}) {
  const lastIndex = Math.max(0, frameCount - 1)

  return (
    <section className="replay-controls" aria-label="Match replay controls">
      <div className="replay-controls-heading">
        <div>
          <span className="section-kicker">READ-ONLY REPLAY</span>
          <p>Checkpoint {index + 1} of {frameCount} · Round {game.roundNumber} · Trick {Math.min(game.tricksPlayedThisRound + 1, game.roundTrickLimit)}</p>
        </div>
        <button className="text-button" onClick={onClose} type="button">Return to live match</button>
      </div>
      <div className="replay-controls-row">
        <button
          aria-label="Go to replay start"
          className="replay-control-button"
          disabled={index === 0}
          onClick={() => onSeek(0)}
          type="button"
        >
          Start
        </button>
        <button
          aria-label={isPlaying ? 'Pause replay' : index >= lastIndex ? 'Replay from start' : 'Play replay'}
          className="replay-control-button"
          onClick={onTogglePlay}
          type="button"
        >
          {isPlaying ? 'Pause' : index >= lastIndex ? 'Replay' : 'Play'}
        </button>
        <button
          aria-label="Previous replay checkpoint"
          className="replay-control-button"
          disabled={index === 0}
          onClick={() => onSeek(Math.max(0, index - 1))}
          type="button"
        >
          Previous
        </button>
        <input
          aria-label="Replay checkpoint"
          aria-valuetext={`Checkpoint ${index + 1} of ${frameCount}`}
          className="replay-timeline"
          max={lastIndex}
          min={0}
          onChange={(event) => onSeek(event.currentTarget.valueAsNumber)}
          type="range"
          value={index}
        />
        <button
          aria-label="Next replay checkpoint"
          className="replay-control-button"
          disabled={index >= lastIndex}
          onClick={() => onSeek(Math.min(lastIndex, index + 1))}
          type="button"
        >
          Next
        </button>
      </div>
      <details className="replay-inspector" open>
        <summary>Inspect game state</summary>
        <pre>{JSON.stringify(game, null, 2)}</pre>
      </details>
    </section>
  )
}

interface GameLayoutProps {
  game: GameState
  isVictorian?: boolean
  logOpen: boolean
  onToggleLog: () => void
  specimenAssignments?: SpecimenAssignments
  children: ReactNode
}

function GameLayout({
  game,
  isVictorian = false,
  logOpen,
  onToggleLog,
  specimenAssignments = {},
  children,
}: GameLayoutProps) {
  return (
    <div className={`game-layout${isVictorian ? ' game-layout--victorian' : ''}`}>
      {isVictorian && <SpecimenIndex game={game} specimenAssignments={specimenAssignments} />}
      <div className="game-content">{children}</div>
      {isVictorian ? (
        <div className="game-right-rail">
          <GameLog log={game.log} open={logOpen} onToggle={onToggleLog} label="Experiment Log" />
          <section className="victorian-live-score" aria-labelledby="victorian-scoreboard-heading">
            <h2 id="victorian-scoreboard-heading">Scoreboard</h2>
            <GameScoreboard game={game} />
          </section>
        </div>
      ) : (
        <GameLog log={game.log} open={logOpen} onToggle={onToggleLog} />
      )}
    </div>
  )
}

function SpecimenIndex({
  game,
  specimenAssignments,
}: {
  game: GameState
  specimenAssignments: SpecimenAssignments
}) {
  const [isOpen, setIsOpen] = useState(true)
  const viruses = game.players.flatMap((player) =>
    game.hands[player.id].filter((item): item is VirusCard => item.kind === 'virus'),
  )

  return (
    <aside className="specimen-index" aria-label="Specimen status">
      <h2>
        <button
          aria-controls="specimen-index-content"
          aria-expanded={isOpen}
          className="specimen-index-toggle"
          onClick={() => setIsOpen((open) => !open)}
          type="button"
        >
          <span>Specimen status</span>
          <span className="specimen-index-total">{viruses.length} held</span>
          <span aria-hidden="true" className="specimen-index-indicator">{isOpen ? '−' : '+'}</span>
        </button>
      </h2>
      <div hidden={!isOpen} id="specimen-index-content">
        <p className="specimen-index-legend">
          These names describe artwork only, not different Virus types. Dormant Viruses have not been exposed or received. Active Viruses have been exposed or received and stay active; they can transfer only from the far-left group.
        </p>
        <ul className="specimen-index-list">
          {SPECIMENS.map((specimen) => {
            const held = viruses.filter(
              (virus) => specimenFormFor(virus.id, specimenAssignments) === specimen.id,
            )
            const activeCount = held.filter((virus) => virus.active).length

            return (
              <li className="specimen-index-item" key={specimen.id}>
                <SpecimenArtwork form={specimen.id} active={activeCount > 0} />
                <span className="specimen-index-details">
                  <strong>{specimen.label}</strong>
                  <span>
                    {held.length === 0
                      ? 'None in hand'
                      : `${activeCount} active · ${held.length - activeCount} dormant`}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      </div>
    </aside>
  )
}

function GameLog({
  log,
  open,
  onToggle,
  label = 'Game log',
}: {
  log: LogEntry[]
  open: boolean
  onToggle: () => void
  label?: string
}) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const wasNearBottom = useRef(true)
  const groups: Array<{ key: string; label: string; entries: LogEntry[] }> = []
  for (const entry of log) {
    const key = `${entry.round}-${entry.trick}`
    const last = groups[groups.length - 1]
    if (last?.key === key) {
      last.entries.push(entry)
    } else {
      groups.push({
        key,
        label: entry.trick === 0 ? `Round ${entry.round}` : `Round ${entry.round} · Trick ${entry.trick}`,
        entries: [entry],
      })
    }
  }

  useEffect(() => {
    const body = bodyRef.current
    if (!open || !body || !wasNearBottom.current) return
    body.scrollTop = body.scrollHeight
  }, [log.length, open])

  return (
    <aside className={`game-log ${open ? 'is-open' : 'is-collapsed'}`} aria-label={label}>
      <button
        aria-expanded={open}
        className="game-log-toggle"
        onClick={onToggle}
        type="button"
      >
        <span aria-hidden="true">{open ? '›' : '‹'}</span>
        <span className="game-log-toggle-label">{label}</span>
      </button>
      {open && (
        <div
          className="game-log-body"
          onScroll={(event) => {
            const body = event.currentTarget
            wasNearBottom.current = body.scrollHeight - body.scrollTop - body.clientHeight < 40
          }}
          ref={bodyRef}
        >
          {groups.map((group) => (
            <section className="game-log-group" key={group.key}>
              <h3>{group.label}</h3>
              <ul>
                {group.entries.map((entry) => (
                  <li className={`log-${entry.kind}`} key={entry.id}>{entry.text}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </aside>
  )
}

interface GameHeaderProps {
  players: number
  onEditPlayers: () => void
  gamepadConnected: boolean
}

function GameHeader({ players, onEditPlayers, gamepadConnected }: GameHeaderProps) {
  return (
    <header className="game-header">
      <a className="brand" href="#" aria-label="R.E.S.E.T. Protocol home">
        <span className="brand-mark" aria-hidden="true">
          <span className="brand-mark-biohazard">☣</span>
          <span className="brand-mark-letter">R</span>
        </span>
        <span>R.E.S.E.T. Protocol</span>
      </a>
      <div className="game-header-center">
        <span className="table-live-dot" />
        VS BOTS <span className="header-divider">/</span> {players} PLAYERS
        {gamepadConnected && (
          <span
            aria-label="Gamepad connected. Use the directional pad or left stick to navigate, and A or Cross to select."
            className="gamepad-connected"
            role="status"
          >
            CONTROLLER READY · D-PAD / STICK + A
          </span>
        )}
      </div>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
        <SoundToggleButton />
        <button className="text-button" onClick={onEditPlayers} type="button">
          <span aria-hidden="true">←</span> Exit game
        </button>
      </div>
    </header>
  )
}

interface OpponentSeatProps {
  game: GameState
  player: Player
  isLeading: boolean
  hasPlayed: boolean
  isCurrentTurn: boolean
  specimenAssignments: SpecimenAssignments
}

function OpponentSeat({ game, player, isLeading, hasPlayed, isCurrentTurn, specimenAssignments }: OpponentSeatProps) {
  const hand = game.hands[player.id]
  const viruses = hand.filter((item): item is VirusCard => item.kind === 'virus')
  const cards = hand.filter((item) => item.kind !== 'virus')
  const active = viruses.filter((virus) => virus.active).length
  const avatarVariant = researcherVariantFor(game.players, player)

  return (
    <div className={`seat ${isLeading ? 'seat--leading' : ''}${isCurrentTurn ? ' is-current-turn' : ''}`}>
      <div className="avatar-wrap">
        <div className={`avatar ${avatarClassFor(game.players, player)}`} aria-hidden="true">
          <span className="avatar-initial">{player.name.trim().charAt(0).toUpperCase()}</span>
          <ResearcherPortrait variant={avatarVariant} />
        </div>
        {isLeading && <LeadMarker playerName={player.name} />}
      </div>
      <div className="seat-details">
        <span className="seat-name">{player.name}</span>
        <span className="seat-status">
          {hasPlayed ? 'Played' : isLeading ? 'Leads' : 'At the table'}
          {BOT_PROFILES[player.name] && <em className="seat-quip"> {BOT_PROFILES[player.name]}</em>}
        </span>
      </div>
      <div className="seat-stats">
        <span><strong>{game.trickWins[player.id] ?? 0}</strong> tricks</span>
        <span><strong>{viruses.length}</strong> viruses</span>
        <QuietStreakStat streak={game.quietTrickStreaks[player.id] ?? 0} />
      </div>
      <div
        className="opponent-hand"
        role="group"
        aria-label={`${cards.length} cards, ${viruses.length} Viruses (${active} Active)`}
      >
        {hand.map((item) =>
          item.kind === 'virus' ? (
            <span
              aria-label={item.active ? 'Active Virus' : 'Dormant Virus'}
              className={`mini-virus ${item.active ? 'is-active' : 'is-dormant'}`}
              key={item.id}
              role="img"
              title={item.active ? 'Active Virus' : 'Dormant Virus'}
            >
              <SpecimenArtwork active={item.active} form={specimenFormFor(item.id, specimenAssignments)} />
              <span aria-hidden="true" className="mini-virus-status">{item.active ? 'A' : 'D'}</span>
            </span>
          ) : (
            <span className="mini-back" key={item.id} />
          ),
        )}
      </div>
    </div>
  )
}

function LeadMarker({ playerName }: { playerName: string }) {
  return (
    <span
      aria-label={`${playerName} leads this trick`}
      className="lead-marker"
      role="img"
      title={`${playerName} leads this trick`}
    >
      L
    </span>
  )
}

interface TrickCenterProps {
  game: GameState
  trick: GameState['trick']
  label: string
  outcome?: TrickOutcome | null
}

function TrickLightning({ players, winnerId }: { players: Player[]; winnerId: PlayerId }) {
  const winner = findPlayer(players, winnerId)
  let endX = 50
  let endY = 5

  if (winner.id === HUMAN_ID) {
    endY = 95
  } else {
    const opponents = players.filter((player) => player.id !== HUMAN_ID)
    const opponentIndex = opponents.findIndex((player) => player.id === winnerId)
    endX = ((opponentIndex + 0.5) / opponents.length) * 100
  }

  const distance = Math.hypot(endX - 50, endY - 50)
  const perpendicularX = -(endY - 50) / distance
  const perpendicularY = (endX - 50) / distance
  const amplitude = Math.min(7, distance * 0.12)
  const points = Array.from({ length: 7 }, (_, index) => {
    const progress = index / 6
    const offset = index === 0 || index === 6 ? 0 : (index % 2 === 0 ? -1 : 1) * amplitude
    return {
      x: 50 + (endX - 50) * progress + perpendicularX * offset,
      y: 50 + (endY - 50) * progress + perpendicularY * offset,
    }
  })
  const path = points
    .map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(' ')

  return (
    <svg aria-hidden="true" className="trick-lightning" preserveAspectRatio="none" viewBox="0 0 100 100">
      <path className="trick-lightning-glow" d={path} pathLength="100" />
      <path className="trick-lightning-bolt" d={path} pathLength="100" />
    </svg>
  )
}

function TrickCenter({ game, trick, label, outcome = null }: TrickCenterProps) {
  const currentIds = new Set(trick.map((play) => play.playerId))
  const missingCount = Math.max(0, game.players.length - trick.length)

  return (
    <div className="trick-center">
      <div className="trick-heading">
        <span className="turn-pulse" />
        <span>{label}</span>
      </div>
      <div className="trick-cards" aria-label="Cards played in the trick">
        {trick.map((play, index) => (
          <div
            className={[
              `trick-play trick-play--${index}`,
              outcome?.canceledPlayerIds.includes(play.playerId) ? 'is-canceled' : '',
              outcome?.winnerId === play.playerId ? 'is-winner' : '',
              play.destroyed ? 'is-destroyed' : '',
            ].join(' ')}
            key={play.card.id}
          >
            <PlayedCardView play={play} />
            <span className="trick-play-name">{findPlayer(game.players, play.playerId).name}</span>
          </div>
        ))}
        {Array.from({ length: missingCount }, (_, index) => (
          <div className="empty-play-slot" key={`empty-${index}`} aria-hidden="true"><span>·</span></div>
        ))}
      </div>
      <p className="trick-caption">
        {trick.length === 0 && game.totalTricksPlayed === 0
          ? 'Four cards make a trick'
          : label === 'LAST TRICK'
            ? game.lastOutcome?.canceled
              ? 'Trick canceled'
              : game.lastOutcome?.winnerId
                ? `${findPlayer(game.players, game.lastOutcome.winnerId).name} won`
                : 'No tricks yet'
          : game.phase === 'destroy-choice'
            ? 'Choose a card to destroy'
            : currentIds.size === game.players.length ? 'Resolving trick' : `${trick.length} of 4 played`}
      </p>
    </div>
  )
}

function HandCard({
  card,
  disabled,
  onClick,
}: {
  card: PlayCard
  disabled: boolean
  onClick: () => void
}) {
  const label = card.kind === 'number'
    ? String(card.value)
    : card.kind === 'joker' ? 'Joker' : 'Destroy card'
  return (
    <button
      aria-label={`Play ${label}`}
      className={`hand-card-button ${disabled ? 'is-blocked' : ''}`}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      <CardFace card={card} />
    </button>
  )
}

function CardFace({ card, compact = false }: { card: PlayCard; compact?: boolean }) {
  const label = card.kind === 'number' ? String(card.value) : card.kind === 'joker' ? 'J' : 'D'
  const valueLabel = card.kind === 'number'
    ? String(card.value)
    : card.kind === 'joker' ? 'JOKER' : 'DESTROY'
  return (
    <span className={`number-card ${card.kind === 'joker' ? 'number-card--joker' : ''} ${card.kind === 'destroy' ? 'number-card--destroy' : ''} ${compact ? 'number-card--compact' : ''}`}>
      <span className="number-card-corner">{label}</span>
      <CardEngraving card={card} />
      <span className="number-card-value">{valueLabel}</span>
      <span className="number-card-corner number-card-corner--bottom">{label}</span>
    </span>
  )
}

function CardEngraving({ card, inTrick = false }: { card: PlayCard; inTrick?: boolean }) {
  let illustration: ReactNode

  if (card.kind === 'joker') {
    illustration = (
      <g>
        <path d="M20 27c4-2 6-10 12-10s8 8 12 10c-6 4-18 4-24 0Z" />
        <path d="m24 17 3-7 5 5 5-5 3 7M24 28v3m8-3v4m8-4v-3" />
        <circle cx="27" cy="10" r="1" />
        <circle cx="37" cy="10" r="1" />
        <path d="M17 16h3m27 0h-3M32 7V5" />
      </g>
    )
  } else if (card.kind === 'destroy') {
    illustration = (
      <g>
        <path d="M22 11h20v21H22zM27 16h10m-10 5h10m-10 5h6" />
        <path d="m18 9 28 27m0-27L18 36" />
      </g>
    )
  } else {
    switch (card.value) {
      case 0:
        illustration = (
          <g>
            <circle cx="32" cy="21" r="7" />
            <ellipse cx="32" cy="21" rx="18" ry="6" transform="rotate(-24 32 21)" />
            <circle cx="47" cy="14" r="1.5" />
            <path d="M28 21h8m-4-4v8" />
          </g>
        )
        break
      case 1:
        illustration = (
          <g>
            <path d="M32 31V12m0 12c-7 0-10-4-10-9 7 0 10 3 10 9Zm0-7c0-6 4-9 10-9 0 6-3 9-10 9Z" />
            <circle cx="32" cy="10" r="2" />
          </g>
        )
        break
      case 2:
        illustration = (
          <g>
            <path d="M32 31V13m0 13c-5 0-8-3-9-8 5 0 8 3 9 8Zm0-8c1-5 4-8 9-8-1 5-4 8-9 8Z" />
            <path d="M25 31h14" />
          </g>
        )
        break
      case 3:
        illustration = (
          <g>
            <path d="M32 31V17m0 7c-5 0-8-3-8-7 5 0 8 2 8 7Zm0-5c0-5 3-8 7-8 0 5-2 8-7 8Zm0 10c5 0 8-3 8-7-5 0-8 2-8 7Z" />
            <circle cx="32" cy="16" r="2" />
          </g>
        )
        break
      case 4:
        illustration = (
          <g>
            <path d="m32 10 4 8 8 3-8 3-4 8-4-8-8-3 8-3 4-8Z" />
            <circle cx="32" cy="21" r="2" />
            <path d="M32 7v3m0 22v3m-14-14h3m22 0h3" />
          </g>
        )
        break
      case 5:
        illustration = (
          <g>
            <circle cx="32" cy="14" r="3" />
            <circle cx="39" cy="19" r="3" />
            <circle cx="36" cy="28" r="3" />
            <circle cx="28" cy="28" r="3" />
            <circle cx="25" cy="19" r="3" />
            <circle cx="32" cy="21" r="2" />
          </g>
        )
        break
      case 6:
        illustration = (
          <g>
            <path d="M32 32V10m0 5c-5 0-8-2-9-6 5 0 8 2 9 6Zm0 5c5 0 8-2 9-6-5 0-8 2-9 6Zm0 3c-5 0-8-2-9-6 5 0 8 2 9 6Zm0 5c5 0 8-2 9-6-5 0-8 2-9 6Z" />
            <path d="M28 32h8" />
          </g>
        )
        break
      default:
        illustration = (
          <g>
            <path d="m32 9 3 8 8-4-4 8 8 3-8 3 4 8-8-4-3 8-3-8-8 4 4-8-8-3 8-3-4-8 8 4 3-8Z" />
            <circle cx="32" cy="24" r="2" />
          </g>
        )
    }
  }

  return (
    <svg
      aria-hidden="true"
      className={`card-engraving${inTrick ? ' card-engraving--trick' : ''}`}
      focusable="false"
      viewBox="0 0 64 42"
    >
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.25">
        <path d="M32 3C19 3 9 11 9 21s10 18 23 18 23-8 23-18S45 3 32 3Z" />
        {illustration}
      </g>
    </svg>
  )
}

function PlayedCardView({ play }: { play: GameState['trick'][number] }) {
  const cardLabel = play.card.kind === 'number'
    ? String(play.card.value)
    : play.card.kind === 'joker' ? 'Joker' : 'Destroy card'
  return (
    <span
      aria-label={play.destroyed ? `${cardLabel}, destroyed before resolution` : cardLabel}
      className={`played-card ${play.card.kind === 'joker' ? 'played-card--joker' : ''} ${play.card.kind === 'destroy' ? 'played-card--destroy' : ''}`}
      role="img"
    >
      <CardEngraving card={play.card} inTrick />
      <strong>
        {play.card.kind === 'number'
          ? play.card.value
          : play.card.kind === 'joker' ? play.copiedValue ?? 'J' : 'D'}
      </strong>
      {play.card.kind === 'joker' && <small>JOKER</small>}
      {play.card.kind === 'destroy' && <small>DESTROY</small>}
      <i className="cancel-x" aria-hidden="true" />
      <i className="redact" aria-hidden="true" />
    </span>
  )
}

function VirusCardView({ item, form }: { item: VirusCard; form: SpecimenForm }) {
  return (
    <div
      className={`virus-card ${item.active ? 'virus-card--active' : ''}`}
      role="img"
      aria-label={`${item.active ? 'Active' : 'Dormant'} ${specimenLabel(form)} Virus in a glass container`}
    >
      <SpecimenArtwork active={item.active} form={form} />
      <span className="virus-symbol" aria-hidden="true">{item.active ? '✳' : '◌'}</span>
      <span className="virus-label">{item.active ? 'ACTIVE' : 'DORMANT'}</span>
    </div>
  )
}

function TrickResult({ game }: { game: GameState }) {
  const outcome = game.lastOutcome
  if (!outcome) return null
  return (
    <div className={`trick-result ${outcome.canceled ? 'trick-result--canceled' : ''}`} role="status">
      {outcome.canceled
        ? 'Trick canceled — no winner.'
        : `${findPlayer(game.players, outcome.winnerId ?? '').name} wins · ${outcome.highestValue} high / ${outcome.lowestValue} low${outcome.hierarchyReversed ? ' · reversed' : ''}`}
      {outcome.exposedPlayerIds.length > 0 && (
        <span>
          {' '}Virus exposed: {outcome.exposedPlayerIds.map((id) => findPlayer(game.players, id).name).join(', ')}
        </span>
      )}
    </div>
  )
}

function QuietStreakStat({ streak }: { streak: number }) {
  return (
    <span
      className="quiet-streak-stat"
      title="Consecutive Virus-free tricks without winning or receiving a Virus"
    >
      <strong>{streak}/10</strong> quiet streak
    </span>
  )
}

function GameScoreboard({
  game,
  winnerIds = [],
}: {
  game: GameState
  winnerIds?: readonly PlayerId[]
}) {
  return (
    <section className="scoreboard" aria-label="Game score">
      {game.players.map((player) => {
        const hand = game.hands[player.id]
        const viruses = hand.filter((item) => item.kind === 'virus')
        const isWinner = winnerIds.includes(player.id)
        return (
          <div
            className={`scoreboard-player ${isWinner ? 'scoreboard-player--winner' : ''}`}
            key={player.id}
          >
            <span className="scoreboard-name">{player.name}</span>
            {isWinner && <span className="scoreboard-winner-label">Winner</span>}
            <span><strong className="victorian-score-count" key={game.trickWins[player.id]}>{game.trickWins[player.id]}</strong> tricks</span>
            <span><strong>{viruses.length}</strong> viruses</span>
            <QuietStreakStat streak={game.quietTrickStreaks[player.id] ?? 0} />
          </div>
        )
      })}
    </section>
  )
}

const SLOT_WIDTH = 32
const ROW_HEIGHT = 52
const LABEL_WIDTH = 116

type SlotPositions = Map<string, { row: number; index: number; active: boolean }>

function layoutPositions(rows: Array<Array<{ id: string; active: boolean }>>): SlotPositions {
  const positions: SlotPositions = new Map()
  rows.forEach((row, rowIndex) =>
    row.forEach((item, index) => positions.set(item.id, { row: rowIndex, index, active: item.active })),
  )
  return positions
}

function VirusAnimation({
  game,
  outcome,
  specimenAssignments,
}: {
  game: GameState
  outcome: TrickOutcome
  specimenAssignments: SpecimenAssignments
}) {
  const [settled, setSettled] = useState(false)
  const [motionOptedIn, setMotionOptedIn] = useState(false)
  const [run, setRun] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(true), 1000)
    return () => window.clearTimeout(timer)
  }, [run])

  const before = layoutPositions(game.players.map((player) => outcome.handsBefore[player.id]))
  const after = layoutPositions(
    game.players.map((player) =>
      game.hands[player.id].map((item) => ({
        id: item.id,
        active: item.kind === 'virus' && item.active,
      })),
    ),
  )
  const kinds = new Map(
    game.players.flatMap((player) =>
      outcome.handsBefore[player.id].map((item) => [item.id, item.kind] as const),
    ),
  )
  const widest = Math.max(
    ...game.players.map((player) => Math.max(outcome.handsBefore[player.id].length, game.hands[player.id].length)),
  )

  const replay = () => {
    const startReplay = () => {
      setSettled(false)
      setRun((value) => value + 1)
    }

    if (!motionOptedIn && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setMotionOptedIn(true)
      window.requestAnimationFrame(() => window.requestAnimationFrame(startReplay))
      return
    }

    setMotionOptedIn(true)
    startReplay()
  }

  return (
    <section className={`virus-animation${motionOptedIn ? ' motion-opted-in' : ''}`} aria-label="Virus movement">
      <div className="virus-animation-header">
        <span className="section-kicker">VIRUS MOVEMENT</span>
        <button
          className="text-button"
          onClick={replay}
          type="button"
        >
          Replay
        </button>
      </div>
      <div
        className="virus-animation-stage"
        style={{ height: game.players.length * ROW_HEIGHT, minWidth: LABEL_WIDTH + widest * SLOT_WIDTH }}
      >
        {game.players.map((player, row) => (
          <div className="virus-animation-label" key={player.id} style={{ top: row * ROW_HEIGHT }}>
            {player.name}
          </div>
        ))}
        {[...kinds.entries()].map(([id, kind]) => {
          const from = before.get(id)
          const to = after.get(id)
          const position = (settled ? to : from) ?? from
          if (!position || !from || !to) return null
          const moves = from.row !== to.row || from.index !== to.index
          const active = settled ? to.active : from.active
          return (
            <span
              className={[
                kind === 'virus' ? 'mini-virus' : 'mini-back',
                kind === 'virus' ? (active ? 'is-active' : 'is-dormant') : '',
                kind === 'virus' && moves ? 'is-moving' : '',
              ].join(' ')}
              key={id}
              style={{
                left: LABEL_WIDTH + position.index * SLOT_WIDTH,
                top: position.row * ROW_HEIGHT + 4,
              }}
            >
              {kind === 'virus' ? (
                <>
                  <SpecimenArtwork active={active} form={specimenFormFor(id, specimenAssignments)} />
                  {active ? 'A' : 'D'}
                </>
              ) : ''}
            </span>
          )
        })}
      </div>
    </section>
  )
}

function resultHeadline(game: GameState, outcome: TrickOutcome): string {
  return outcome.canceled
    ? 'Canceled.'
    : `${findPlayer(game.players, outcome.winnerId ?? '').name} takes it.`
}

function TrickResultPanel({
  game,
  outcome,
  specimenAssignments,
}: {
  game: GameState
  outcome: TrickOutcome
  specimenAssignments: SpecimenAssignments
}) {
  const events = outcome.virusEvents

  return (
    <section className="result-panel" aria-label="Trick result">
      <VirusAnimation game={game} outcome={outcome} specimenAssignments={specimenAssignments} />
      {events.length > 0 && (
        <ul className="virus-events">
          {events.map((event, index) => (
            <li className={`log-${virusEventLogKind(event)}`} key={`${event.type}-${index}`}>
              {formatVirusEvent(event, game.players)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function RoundCompleteScreen({
  game,
  gamepadConnected,
  onNextRound,
  onDebugVirusAbilityChange,
  onEditPlayers,
  onReplay,
}: {
  game: GameState
  gamepadConnected: boolean
  onNextRound: () => void
  onDebugVirusAbilityChange: (ability: VirusAbilityId | null) => void
  onEditPlayers: () => void
  onReplay: () => void
}) {
  return (
    <main className="game-shell">
      <GameHeader
        gamepadConnected={gamepadConnected}
        players={game.players.length}
        onEditPlayers={onEditPlayers}
      />
      <div className="endgame-content endgame-content--round">
        <div className="eyebrow"><span className="eyebrow-dot" /> ROUND {game.roundNumber} COMPLETE</div>
        <h1>Shuffle up.</h1>
        <p className="setup-intro">
          All play cards return to the deck. Virus cards stay with their owners.
        </p>
        {game.lastOutcome && <TrickResult game={game} />}
        <GameScoreboard game={game} />
        <button className="text-button replay-endgame-button" onClick={onReplay} type="button">Replay match</button>
        <label className="debug-ability-control debug-ability-control--round">
          <span>Debug ability for round {game.roundNumber + 1}</span>
          <select
            onChange={(event) => {
              const value = event.target.value
              onDebugVirusAbilityChange(value === 'random' || !isVirusAbilityId(value) ? null : value)
            }}
            value={game.debugVirusAbility ?? 'random'}
          >
            <option value="random">Random (normal)</option>
            {Object.entries(VIRUS_ABILITY_LABELS).map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </label>
        <button className="primary-button" onClick={onNextRound} type="button">
          Deal round {game.roundNumber + 1}<span aria-hidden="true">→</span>
        </button>
        <RulesSection destroyCardMode={game.destroyCardMode} virusAbilitiesEnabled={game.virusAbilitiesEnabled} virusMovementMode={game.virusMovementMode} />
      </div>
    </main>
  )
}

function GameOverScreen({
  game,
  gamepadConnected,
  logOpen,
  onNewGame,
  onToggleLog,
  onReplay,
}: {
  game: GameState
  gamepadConnected: boolean
  logOpen: boolean
  onNewGame: () => void
  onToggleLog: () => void
  onReplay: () => void
}) {
  const winners = game.winnerIds.map((id) => findPlayer(game.players, id))
  return (
    <main className="game-shell">
      <GameHeader
        gamepadConnected={gamepadConnected}
        players={game.players.length}
        onEditPlayers={onNewGame}
      />
      <GameLayout game={game} logOpen={logOpen} onToggleLog={onToggleLog}>
        <div className="endgame-content endgame-content--final">
          <div className="eyebrow"><span className="eyebrow-dot" /> GAME OVER</div>
          <h1>{winners.length === 1 ? `${winners[0].name} wins.` : 'A shared victory.'}</h1>
          <p className="setup-intro">
            {winners.map((player) => player.name).join(' & ')} claimed the table after {game.totalTricksPlayed} tricks.
          </p>
          <GameScoreboard game={game} winnerIds={game.winnerIds} />
          <button className="text-button replay-endgame-button" onClick={onReplay} type="button">Replay match</button>
          <button className="primary-button" onClick={onNewGame} type="button">
            Play again<span aria-hidden="true">↗</span>
          </button>
          <RulesSection destroyCardMode={game.destroyCardMode} virusAbilitiesEnabled={game.virusAbilitiesEnabled} virusMovementMode={game.virusMovementMode} />
        </div>
      </GameLayout>
    </main>
  )
}

export default App


function SoundToggleButton() {
  const [muted, setMuted] = useState(isSoundMuted)
  return (
    <button
      aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
      aria-pressed={muted}
      className={`sound-toggle${muted ? ' is-muted' : ''}`}
      onClick={() => setMuted(toggleSoundMuted())}
      type="button"
    >
      <span aria-hidden="true">{muted ? '🔇' : '🔊'}</span>
      <span>{muted ? 'Muted' : 'SFX'}</span>
    </button>
  )
}
