import { canUseVirusAbility, getDestroyTargets, getJokerCopyTargets, getPlayableCards, getVirusAbilityTargets } from '../game/engine'
import { NUMBER_CARD_ICON_FILES } from '../game/card-icons'
import { layoutHandPositions } from '../game/hand-layout'
import type { GameState, HandItem, Player, PlayCard, VirusAbilityId, VirusMovementMode } from '../game/types'
import { formatVirusEvent } from '../game/virus-log'
import { SPECIMENS, specimenFormForId, specimenLabel } from '../specimens'

export type LauncherTheme = 'victorian' | 'dossier' | 'classic'
export type LauncherDifficulty = 'easy' | 'normal' | 'hard'
export type LauncherOverlay = 'none' | 'rules' | 'log' | 'name' | 'hands' | 'virus-replay'

export interface LauncherSettings {
  name: string
  difficulty: LauncherDifficulty
  movement: VirusMovementMode
  destroy: boolean
  virusAbilities: boolean
  debugVirusAbility: VirusAbilityId | null
  theme: LauncherTheme
}

export interface LauncherView {
  game: GameState | null
  settings: LauncherSettings
  overlay: LauncherOverlay
  selectedId: string
  rulesPage: number
  logPage: number
  seenTrick: number
  movementReplayStartedAt: number
  connected: boolean
  resumeAvailable: boolean
  saveNotice: string
}

export interface LauncherControl {
  id: string
  action: string
  label: string
  x: number
  y: number
  width: number
  height: number
  disabled?: boolean
}

interface Palette {
  background: string
  panel: string
  panelAlt: string
  ink: string
  muted: string
  accent: string
  accentDark: string
  line: string
  felt: string
  card: string
  cardInk: string
  danger: string
  virus: string
}

const PALETTES: Record<LauncherTheme, Palette> = {
  dossier: {
    background: '#e9e4d7',
    panel: '#f5f1e7',
    panelAlt: '#e4dfd1',
    ink: '#29382f',
    muted: '#647166',
    accent: '#728b63',
    accentDark: '#3e5b46',
    line: '#c6bfac',
    felt: '#315444',
    card: '#fffdf5',
    cardInk: '#27372e',
    danger: '#a6453a',
    virus: '#80a95d',
  },
  victorian: {
    background: '#1e211c',
    panel: '#302d25',
    panelAlt: '#40392c',
    ink: '#f0e2c5',
    muted: '#b5a98e',
    accent: '#d1ac72',
    accentDark: '#81643e',
    line: '#756747',
    felt: '#263d32',
    card: '#eee3cc',
    cardInk: '#302b21',
    danger: '#c66a52',
    virus: '#86a66a',
  },
  classic: {
    background: '#dce6e2',
    panel: '#f5f8f6',
    panelAlt: '#e7eeeb',
    ink: '#1c3045',
    muted: '#5e7180',
    accent: '#b74f4f',
    accentDark: '#8b373d',
    line: '#bdcbc6',
    felt: '#1e5845',
    card: '#fffefa',
    cardInk: '#24364a',
    danger: '#b43e3e',
    virus: '#658e4d',
  },
}

const RULE_PAGES = [
  {
    title: 'The objective',
    lines: [
      'Four players: you and three bots. Each trick has one play per player.',
      'Win by collecting all four Viruses while all four are Active; by being Virus-free after winning 10 tricks; or by staying Virus-free for 10 consecutive tricks without winning or receiving one.',
      'High wins. The lowest unique value can receive an exposed Active Virus. Winning can move your own Virus toward exposure.',
    ],
  },
  {
    title: 'Play a trick',
    lines: [
      'Play one card clockwise. A repeated rank cancels that rank; two different repeated ranks, four of a kind, or no remaining unique ranks cancels the whole trick.',
      'The highest unique value wins and leads next. If canceled, the lead passes clockwise from the previous leader. The lowest unique value is the Virus-transfer target.',
      'A Joker copies a number after all plays. Two Jokers cancel; a Joker cannot copy another Joker and has no value if no number was played.',
      'With Destroy mode on, its owner removes an opponent number or Joker before resolution. The removed play has no effect.',
    ],
  },
  {
    title: 'Viruses',
    lines: [
      'Three matching cards expose the Dormant Viruses of the first two players who matched, even if the trick is canceled.',
      'After a non-canceled trick, the winner moves the leftmost uninterrupted Virus group left by the spread between valid values. A triple contributes to the spread but cannot win.',
      'All mode moves the whole group; One mode moves only its leftmost Virus. A Virus reaching the far left becomes Active.',
      'After movement, every Virus in the exposed far-left group is eligible regardless of Active/Dormant status, including Viruses exposed by plays or triples, or moved there this trick.',
      'One mode transfers or resets the leftmost exposed Virus per owner; All mode does so for every exposed Virus. The low player receives them unless they own them, in which case they reset to the far right.',
    ],
  },
  {
    title: 'Deals and legal plays',
    lines: [
      'The first deal gives each player seven play cards and one Dormant Virus, with four play cards undealt. Later deals give each player eight cards total, counting Viruses.',
      'Before your first play of a round, place your Joker (and Destroy card, if enabled) to the left or right of your number cards. Numbers stay low-to-high; Viruses stay to the right.',
      'If number cards sit between your Viruses, play those first. Otherwise, play to the right of your rightmost Virus; if there are no cards there, any card is legal.',
      'A round lasts as many tricks as the smallest play-card hand. Canceled tricks count. Play cards are reshuffled between rounds; Viruses, trick wins, and quiet streaks carry over.',
      'Optional Virus Abilities mode gives everyone one randomly shared ability each round. Use it once per trick on your turn if you have an Active Virus; your leftmost Active Virus becomes Dormant in place.',
      'Abilities: reverse hierarchy (0 highest), reset an opponent Virus to the right, expose any opponent Virus, or destroy your own play.',
    ],
  },
]

const VIRUS_ABILITY_LABELS: Record<VirusAbilityId, string> = {
  'reverse-hierarchy': 'REVERSE HIERARCHY',
  'reset-virus': 'RESET AN OPPONENT VIRUS',
  'expose-virus': 'EXPOSE AN OPPONENT VIRUS',
  'destroy-own-play': 'DESTROY YOUR OWN PLAY',
}

function palette(theme: LauncherTheme): Palette {
  return PALETTES[theme]
}

function readableFontSize(size: number): number {
  if (size < 12) return size + 2
  if (size < 18) return size + 1
  return size
}

function text(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string,
  weight = 400,
  align: CanvasTextAlign = 'left',
): void {
  ctx.fillStyle = color
  ctx.font = `${weight} ${readableFontSize(size)}px sans-serif`
  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(value, x, y)
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  value: string,
  x: number,
  y: number,
  width: number,
  lineHeight: number,
  color: string,
  size = 13,
): number {
  const fontSize = readableFontSize(size)
  const rowHeight = Math.max(lineHeight, fontSize + 1)
  ctx.font = `${fontSize}px sans-serif`
  ctx.fillStyle = color
  const words = value.split(/\s+/)
  let line = ''
  let nextY = y
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (line && ctx.measureText(candidate).width > width) {
      ctx.fillText(line, x, nextY)
      line = word
      nextY += rowHeight
    } else {
      line = candidate
    }
  }

  if (line) {
    ctx.fillText(line, x, nextY)
    nextY += rowHeight
  }
  return nextY
}

function panel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  border: string,
): void {
  ctx.fillStyle = color
  ctx.fillRect(x, y, width, height)
  ctx.strokeStyle = border
  ctx.lineWidth = 1
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1)
}

function button(
  ctx: CanvasRenderingContext2D,
  controls: LauncherControl[],
  view: LauncherView,
  p: Palette,
  id: string,
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  action = id,
  selected = false,
  disabled = false,
): void {
  const focused = view.selectedId === id
  const active = selected
  const fill = disabled
    ? p.panelAlt
    : focused ? p.accentDark : active ? p.accent : p.panel
  const color = disabled ? p.muted : focused || active ? '#fffdf5' : p.ink
  ctx.fillStyle = fill
  ctx.fillRect(x, y, width, height)
  ctx.strokeStyle = focused ? p.ink : active ? p.accentDark : p.line
  ctx.lineWidth = focused ? 2 : 1
  ctx.strokeRect(x + 1, y + 1, width - 2, height - 2)
  text(ctx, label, x + width / 2, y + height / 2 + 5, 12, color, 600, 'center')
  controls.push({ id, action, label, x, y, width, height, disabled })
}

function background(ctx: CanvasRenderingContext2D, p: Palette): void {
  ctx.fillStyle = p.background
  ctx.fillRect(0, 0, 640, 480)
}

function header(
  ctx: CanvasRenderingContext2D,
  view: LauncherView,
  p: Palette,
  controls: LauncherControl[],
  showExit = false,
): void {
  ctx.fillStyle = p.panel
  ctx.fillRect(0, 0, 640, 38)
  ctx.fillStyle = p.accent
  ctx.fillRect(0, 36, 640, 2)
  text(ctx, 'R', 18, 26, 22, p.accentDark, 700)
  text(ctx, 'R.E.S.E.T. PROTOCOL', 42, 24, 13, p.ink, 700)
  text(
    ctx,
    view.saveNotice
      ? 'SAVE ISSUE · SEE SETUP'
      : view.connected ? 'D-PAD / STICK · A SELECT' : 'SOLO VS THREE BOTS',
    326,
    23,
    9,
    p.muted,
    600,
    'center',
  )
  let right = 624
  const addHeaderButton = (id: string, label: string, action: string) => {
    right -= 52
    button(ctx, controls, view, p, id, label, right, 5, 48, 27, action)
    right -= 5
  }
  addHeaderButton('open-rules', 'RULES', 'open-rules')
  if (view.game && view.game.log.length > 0) addHeaderButton('open-log', 'LOG', 'open-log')
  if (showExit) {
    addHeaderButton('exit', 'EXIT', 'exit')
    if (view.game) addHeaderButton('toggle-hands', 'HANDS', 'toggle-hands')
  }
}

function setupScreen(
  ctx: CanvasRenderingContext2D,
  view: LauncherView,
  p: Palette,
  controls: LauncherControl[],
): void {
  background(ctx, p)
  header(ctx, view, p, controls)
  text(ctx, 'YOUR TABLE, YOUR CALL.', 26, 69, 10, p.accentDark, 700)
  text(ctx, 'The table is yours.', 26, 102, 27, p.ink, 700)
  text(ctx, 'Collect Viruses or shed them. Win tricks against three bots.', 28, 124, 12, p.muted)

  panel(ctx, 22, 139, 596, 276, p.panel, p.line)
  text(ctx, 'YOUR SEAT', 40, 164, 10, p.muted, 700)
  text(ctx, view.settings.name.trim() || 'You', 40, 190, 18, p.ink, 600)
  button(ctx, controls, view, p, 'edit-name', 'EDIT NAME', 183, 170, 90, 28, 'edit-name')
  text(ctx, 'Ada · Bram · Cleo', 292, 188, 12, p.ink, 600)
  text(ctx, 'BOT DIFFICULTY', 40, 220, 10, p.muted, 700)
  const difficulties: Array<[LauncherDifficulty, string]> = [
    ['easy', 'EASY'],
    ['normal', 'NORMAL'],
    ['hard', 'HARD'],
  ]
  difficulties.forEach(([value, label], index) =>
    button(ctx, controls, view, p, `difficulty-${value}`, label, 40 + index * 82, 229, 76, 29, `difficulty:${value}`, view.settings.difficulty === value),
  )

  text(ctx, 'THEME', 330, 164, 10, p.muted, 700)
  const themes: Array<[LauncherTheme, string]> = [
    ['dossier', 'DOSSIER'],
    ['victorian', 'VICTORIAN'],
    ['classic', 'CLASSIC'],
  ]
  themes.forEach(([value, label], index) =>
    button(ctx, controls, view, p, `theme-${value}`, label, 330 + index * 88, 170, 82, 29, `theme:${value}`, view.settings.theme === value),
  )

  text(ctx, 'VIRUS MOVEMENT', 40, 286, 10, p.muted, 700)
  button(ctx, controls, view, p, 'movement-all', 'ALL ELIGIBLE', 40, 295, 114, 29, 'movement:all', view.settings.movement === 'all')
  button(ctx, controls, view, p, 'movement-one', 'ONE VIRUS', 160, 295, 104, 29, 'movement:one', view.settings.movement === 'one')
  wrapText(ctx, 'All moves the group and transfers all exposed; One moves one and transfers one per owner.', 40, 341, 260, 12, p.muted, 9)
  text(ctx, 'DESTROY CARD', 330, 286, 10, p.muted, 700)
  button(ctx, controls, view, p, 'destroy-off', 'OFF', 330, 295, 62, 29, 'destroy:off', !view.settings.destroy)
  button(ctx, controls, view, p, 'destroy-on', 'ON', 398, 295, 62, 29, 'destroy:on', view.settings.destroy)
  wrapText(ctx, 'Replaces one 0; remove an opponent play.', 330, 341, 128, 13, p.muted, 9)
  text(ctx, 'VIRUS ABILITIES', 470, 286, 10, p.muted, 700)
  const abilitiesOn = view.settings.virusAbilities || view.settings.debugVirusAbility !== null
  button(ctx, controls, view, p, 'abilities-off', 'OFF', 470, 295, 58, 29, 'abilities:off', !abilitiesOn)
  button(ctx, controls, view, p, 'abilities-on', 'ON', 532, 295, 58, 29, 'abilities:on', abilitiesOn)
  wrapText(ctx, 'One random shared ability each round.', 470, 341, 128, 13, p.muted, 9)
  text(ctx, 'DEBUG ABILITY', 40, 355, 9, p.accentDark, 700)
  text(ctx, debugAbilityLabel(view.settings.debugVirusAbility), 40, 374, 9, p.ink, 600)
  button(ctx, controls, view, p, 'debug-ability-prev', '−', 174, 344, 36, 27, 'debug-ability:prev')
  button(ctx, controls, view, p, 'debug-ability-next', '+', 216, 344, 36, 27, 'debug-ability:next')

  text(
    ctx,
    view.resumeAvailable ? 'You lead the first trick.' : 'Seven play cards and one Dormant Virus each. You lead.',
    40,
    384,
    10,
    p.muted,
  )
  text(ctx, 'D-pad / stick to move · A to select', 40, 402, 9, p.muted)
  if (view.resumeAvailable) {
    button(ctx, controls, view, p, 'resume-game', 'RESUME', 350, 365, 105, 36, 'resume-game')
    button(ctx, controls, view, p, 'start', 'NEW MATCH', 464, 365, 132, 36, 'start')
    text(ctx, 'NEW MATCH replaces saved game.', 350, 419, 9, p.muted, 500)
  } else {
    button(ctx, controls, view, p, 'start', 'DEAL THE CARDS  →', 422, 365, 174, 36, 'start')
  }
  if (view.saveNotice) {
    wrapText(ctx, view.saveNotice, 40, 438, 560, 11, p.danger, 9)
  }
}


const PIXEL_VIRUS_COLOR_MAP: Record<string, string> = {
  asymmetrical: 'green',
  round: 'yellow',
  flowing: 'blue',
  curled: 'pink',
  lobed: 'red',
}

const pixelSpriteCache = new Map<string, HTMLImageElement>()
const pixelLightningCache = new Map<string, HTMLImageElement>()
const numberCardIconCache = new Map<string, HTMLImageElement>()

function loadLauncherImage(cache: Map<string, HTMLImageElement>, key: string, path: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null
  let img = cache.get(key)
  if (!img) {
    img = new Image()
    img.src = new URL(`${import.meta.env.BASE_URL}assets/${path}`, import.meta.url).href
    cache.set(key, img)
  }
  return img.complete && img.naturalWidth > 0 ? img : null
}

function getPixelVirusSprite(form: string, active: boolean): HTMLImageElement | null {
  const color = PIXEL_VIRUS_COLOR_MAP[form] ?? 'green'
  const state = active ? 'active' : 'dormant'
  const key = `${color}_${state}`
  return loadLauncherImage(pixelSpriteCache, key, `pixel/virus_${color}_${state}.png`)
}

function drawRetroLightningOverlay(
  ctx: CanvasRenderingContext2D,
  form: string,
  color: string,
  tick: number,
): void {
  const spriteColor = PIXEL_VIRUS_COLOR_MAP[form] ?? 'green'
  const sprite = loadLauncherImage(
    pixelLightningCache,
    spriteColor,
    `lightning/lightning_${spriteColor}_vertical_sheet_8f.png`,
  )
  ctx.save()
  if (sprite) {
    const frameWidth = sprite.naturalWidth / 8
    const frame = Math.floor(tick / 75) % 8
    const previousSmoothing = ctx.imageSmoothingEnabled
    ctx.imageSmoothingEnabled = false
    ctx.globalAlpha = 0.84
    ctx.drawImage(sprite, frame * frameWidth, 0, frameWidth, sprite.naturalHeight, 270, 72, 100, 200)
    ctx.imageSmoothingEnabled = previousSmoothing
  } else {
    ctx.globalAlpha = 0.88
    ctx.strokeStyle = color
    ctx.lineWidth = 4
    const cx = 320 + Math.sin(tick * 0.7) * 6
    ctx.beginPath()
    ctx.moveTo(cx - 12, 72)
    ctx.lineTo(cx + 14, 148)
    ctx.lineTo(cx - 10, 178)
    ctx.lineTo(cx + 18, 256)
    ctx.lineTo(cx - 6, 304)
    ctx.stroke()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.6
    ctx.stroke()
  }
  ctx.restore()
}

function drawVirus(
  ctx: CanvasRenderingContext2D,
  item: Pick<Extract<HandItem, { kind: 'virus' }>, 'id' | 'active'>,
  x: number,
  y: number,
  width: number,
  height: number,
  p: Palette,
  theme: LauncherTheme,
): void {
  const form = specimenFormForId(item.id)
  const specimen = SPECIMENS.find((entry) => entry.id === form) ?? SPECIMENS[0]
  ctx.fillStyle = p.panelAlt
  ctx.fillRect(x, y, width, height)
  ctx.strokeStyle = item.active ? p.danger : p.line
  ctx.lineWidth = item.active ? 2 : 1
  ctx.strokeRect(x + 1, y + 1, width - 2, height - 2)
  ctx.strokeStyle = p.accentDark
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x + width * 0.28, y + height * 0.18)
  ctx.lineTo(x + width * 0.72, y + height * 0.18)
  ctx.lineTo(x + width * 0.65, y + height * 0.76)
  ctx.lineTo(x + width * 0.35, y + height * 0.76)
  ctx.closePath()
  ctx.stroke()
  const cx = x + width / 2
  const cy = y + height * 0.45
  const pixelSprite = getPixelVirusSprite(form, item.active)
  if (pixelSprite) {
    const prevSmooth = ctx.imageSmoothingEnabled
    ctx.imageSmoothingEnabled = false
    const spriteSize = Math.min(width - 6, height - 26)
    if (item.active) {
      ctx.save()
      ctx.fillStyle = specimen.color
      ctx.globalAlpha = 0.24
      ctx.beginPath()
      ctx.arc(cx, cy, spriteSize * 0.56, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.drawImage(pixelSprite, Math.round(cx - spriteSize / 2), Math.round(cy - spriteSize / 2), spriteSize, spriteSize)
    ctx.imageSmoothingEnabled = prevSmooth
  } else {
    ctx.fillStyle = specimen.color
    ctx.beginPath()
    ctx.arc(cx, cy, Math.min(width, height) * 0.16, 0, Math.PI * 2)
    ctx.fill()
  }
  const stateLabel = width < 36 ? (item.active ? 'A' : 'D') : item.active ? 'ACTIVE' : 'DORMANT'
  text(ctx, stateLabel, cx, y + height - 5, 7, p.ink, 700, 'center')
  if (theme === 'victorian' && width > 40) {
    text(ctx, specimenLabel(form).toUpperCase(), cx, y + height - 14, 6, p.muted, 500, 'center')
  }
}

function cardLabel(card: PlayCard): string {
  if (card.kind === 'number') return String(card.value)
  return card.kind === 'joker' ? 'J' : 'D'
}

function drawCard(
  ctx: CanvasRenderingContext2D,
  card: PlayCard,
  x: number,
  y: number,
  width: number,
  height: number,
  p: Palette,
  theme: LauncherTheme,
  playable: boolean,
  focused: boolean,
  selected = false,
): void {
  ctx.fillStyle = playable ? p.card : p.panelAlt
  ctx.fillRect(x, y, width, height)
  ctx.strokeStyle = focused ? p.accent : selected ? p.danger : p.line
  ctx.lineWidth = focused ? 3 : selected ? 2 : 1
  ctx.strokeRect(x + 1, y + 1, width - 2, height - 2)
  const icon = card.kind === 'number' && theme === 'victorian'
    ? loadLauncherImage(
        numberCardIconCache,
        String(card.value),
        `icons/${NUMBER_CARD_ICON_FILES[card.value]}`,
      )
    : null
  if (icon) {
    const iconBoundsWidth = width - 12
    const iconBoundsHeight = height * 0.44
    const scale = Math.min(iconBoundsWidth / icon.naturalWidth, iconBoundsHeight / icon.naturalHeight)
    const iconWidth = icon.naturalWidth * scale
    const iconHeight = icon.naturalHeight * scale
    ctx.drawImage(icon, x + (width - iconWidth) / 2, y + 5, iconWidth, iconHeight)
    text(ctx, cardLabel(card), x + width / 2, y + height * 0.79, Math.min(19, width * 0.34), playable ? p.cardInk : p.muted, 700, 'center')
  } else {
    text(ctx, cardLabel(card), x + width / 2, y + height * 0.52, Math.min(24, width * 0.48), playable ? p.cardInk : p.muted, 700, 'center')
  }
  const label = card.kind === 'number' ? 'NUMBER' : card.kind === 'joker' ? 'JOKER' : 'DESTROY'
  if (card.kind !== 'number' || height >= 70) {
    text(ctx, label, x + width / 2, y + height - 7, 7, p.muted, 700, 'center')
  }
}

function playerName(players: readonly Player[], playerId: string | null): string {
  return players.find((player) => player.id === playerId)?.name ?? 'No one'
}

function scoreLine(game: GameState, player: Player): string {
  const viruses = game.hands[player.id].filter((item) => item.kind === 'virus')
  return `${game.trickWins[player.id] ?? 0} tricks  ·  ${viruses.length} viruses  ·  ${game.quietTrickStreaks[player.id] ?? 0}/10 quiet`
}

function abilityLabel(ability: VirusAbilityId): string {
  return VIRUS_ABILITY_LABELS[ability]
}

function debugAbilityLabel(ability: VirusAbilityId | null): string {
  if (ability === null) return 'RANDOM'
  if (ability === 'reverse-hierarchy') return 'REVERSE'
  if (ability === 'reset-virus') return 'RESET'
  if (ability === 'expose-virus') return 'EXPOSE'
  return 'DESTROY PLAY'
}

function addGameControls(
  ctx: CanvasRenderingContext2D,
  view: LauncherView,
  p: Palette,
  controls: LauncherControl[],
  game: GameState,
  pendingOutcome: boolean,
): void {
  const playerId = game.players[0].id
  const hand = game.hands[playerId]
  const humanTurn = !pendingOutcome
    && game.phase === 'playing'
    && game.currentPlayerId === playerId
  if (humanTurn) {
    const hasSpecial = hand.some((item) => item.kind === 'joker' || item.kind === 'destroy')
    if (hasSpecial && !game.jokerSideLockedByPlayer[playerId]) {
      button(ctx, controls, view, p, 'joker-left', 'SPECIAL LEFT', 30, 277, 112, 28, 'joker:left', game.jokerSideByPlayer[playerId] === 'left')
      button(ctx, controls, view, p, 'joker-right', 'SPECIAL RIGHT', 148, 277, 124, 28, 'joker:right', game.jokerSideByPlayer[playerId] === 'right')
    }
  }

  if (humanTurn && game.virusAbilitiesEnabled && game.roundVirusAbility) {
    text(ctx, `ROUND ABILITY · ${abilityLabel(game.roundVirusAbility)}`, 320, 298, 9, p.accentDark, 700, 'center')
    if (canUseVirusAbility(game, playerId)) {
      if (game.roundVirusAbility === 'reset-virus' || game.roundVirusAbility === 'expose-virus') {
        text(ctx, 'Choose an opponent Virus', 320, 313, 8, p.muted, 500, 'center')
        const targets = getVirusAbilityTargets(game)
        targets.forEach((virus, index) => {
          const label = `${playerName(game.players, virus.ownerId)} · ${virus.active ? 'ACTIVE' : 'DORMANT'}`
          button(
            ctx,
            controls,
            view,
            p,
            `ability-target-${virus.id}`,
            label,
            22 + index * 150,
            320,
            142,
            31,
            `ability-target:${virus.id}`,
          )
        })
        if (targets.length === 0) text(ctx, 'No opponent Viruses to target.', 320, 338, 8, p.muted, 500, 'center')
      } else {
        const label = game.roundVirusAbility === 'destroy-own-play' ? 'USE & DESTROY PLAY' : 'USE ABILITY'
        button(ctx, controls, view, p, 'ability-use', label, 242, 307, 156, 31, 'ability:use')
      }
    } else {
      const status = game.abilityUsedPlayerIds.includes(playerId)
        ? 'Already used this trick.'
        : 'Need an Active Virus to use it.'
      text(ctx, status, 320, 316, 8, p.muted, 500, 'center')
    }
  }

  if (!pendingOutcome && game.phase === 'destroy-choice' && game.currentPlayerId === playerId) {
    const targets = getDestroyTargets(game)
    text(ctx, 'Choose an opponent play to destroy', 320, 298, 12, p.ink, 600, 'center')
    targets.forEach((play, index) => {
      const card = play.card
      const label = `${playerName(game.players, play.playerId)} · ${card.kind === 'number' ? card.value : 'Joker'}`
      button(ctx, controls, view, p, `destroy-target-${card.id}`, label, 22 + index * 150, 308, 142, 35, `destroy:${card.id}`)
    })
  } else if (!pendingOutcome && game.phase === 'joker-choice' && game.currentPlayerId === playerId) {
    const targets = getJokerCopyTargets(game)
    text(ctx, 'Choose the value your Joker copies', 320, 298, 12, p.ink, 600, 'center')
    targets.forEach((value, index) =>
      button(ctx, controls, view, p, `joker-copy-${value}`, `COPY ${value}`, 232 + index * 58, 308, 52, 35, `joker-copy:${value}`),
    )
  } else if (!pendingOutcome && (game.phase === 'handoff' || game.phase === 'joker-handoff')) {
    text(ctx, 'Passing the table…', 320, 302, 12, p.muted, 600, 'center')
  }

  if (pendingOutcome) {
    if (game.lastOutcome?.virusEvents.length) {
      button(ctx, controls, view, p, 'virus-movement', 'VIRUS MOVEMENT', 252, 294, 172, 31, 'open-virus-replay')
    }
    button(ctx, controls, view, p, 'continue', 'CONTINUE  →', 440, 294, 156, 31, 'continue')
  }

  const legal = humanTurn ? new Set(getPlayableCards(game, playerId).map((card) => card.id)) : new Set<string>()
  const cardItems = hand.filter((item): item is PlayCard => item.kind !== 'virus')
  const virusCount = hand.filter((item) => item.kind === 'virus').length
  const itemCount = hand.length
  const gap = 5
  const cardWidth = Math.min(58, Math.floor((580 - (itemCount - 1) * gap) / itemCount))
  const total = itemCount * cardWidth + (itemCount - 1) * gap
  let x = Math.round((640 - total) / 2)
  const y = 375
  for (const item of hand) {
    const playable = humanTurn && item.kind !== 'virus' && legal.has(item.id)
    if (item.kind === 'virus') {
      drawVirus(ctx, item, x, y, cardWidth, 82, p, view.settings.theme)
    } else {
      const id = `card-${item.id}`
      drawCard(ctx, item, x, y, cardWidth, 82, p, view.settings.theme, playable, view.selectedId === id)
      if (playable) controls.push({ id, action: `play:${item.id}`, label: `Play ${cardLabel(item)}`, x, y, width: cardWidth, height: 82 })
    }
    x += cardWidth + gap
  }
  text(ctx, `${playerName(game.players, playerId)} · ${cardItems.length} cards · ${virusCount} Viruses`, 320, 367, 9, p.muted, 600, 'center')
}

function gameScreen(
  ctx: CanvasRenderingContext2D,
  view: LauncherView,
  p: Palette,
  controls: LauncherControl[],
  game: GameState,
): void {
  const pendingOutcome = Boolean(game.lastOutcome && game.totalTricksPlayed > view.seenTrick)
  background(ctx, p)
  header(ctx, view, p, controls, true)
  text(ctx, `ROUND ${game.roundNumber}  ·  TRICK ${Math.min(game.tricksPlayedThisRound + 1, game.roundTrickLimit)} / ${game.roundTrickLimit}`, 24, 60, 10, p.accentDark, 700)
  const title = pendingOutcome
    ? game.lastOutcome?.canceled ? 'Canceled.' : `${playerName(game.players, game.lastOutcome?.winnerId ?? null)} takes it.`
    : game.phase === 'destroy-choice' && game.currentPlayerId === game.players[0].id
      ? 'Choose a card to destroy.'
      : game.phase === 'joker-choice' && game.currentPlayerId === game.players[0].id
        ? 'Choose your copy.'
        : game.phase === 'playing' && game.currentPlayerId === game.players[0].id
          ? 'Play your card.'
          : `${playerName(game.players, game.currentPlayerId)} is thinking.`
  text(ctx, title, 24, 82, 19, p.ink, 700)
  text(ctx, 'Y / △  HAND MAP', 616, 82, 8, p.accentDark, 700, 'right')
  text(ctx, `${game.totalTricksPlayed} total tricks`, 616, 61, 9, p.muted, 500, 'right')
  if (game.virusAbilitiesEnabled && game.roundVirusAbility) {
    text(ctx, `SHARED ABILITY · ${abilityLabel(game.roundVirusAbility)}`, 320, 151, 8, p.accentDark, 700, 'center')
  }

  const opponents = game.players.slice(1)
  const trickPlayerIds = new Set(game.trick.map((play) => play.playerId))
  opponents.forEach((player, index) => {
    const x = 22 + index * 200
    panel(ctx, x, 94, 190, 52, p.panel, p.line)
    const leading = game.leaderPlayerId === player.id
    text(ctx, `${leading ? '◆ ' : ''}${player.name}${trickPlayerIds.has(player.id) ? ' · PLAYED' : ''}`, x + 10, 112, 11, p.ink, 700)
    text(ctx, scoreLine(game, player), x + 10, 130, 9, p.muted)
    const hand = game.hands[player.id]
    const virus = hand.filter((item) => item.kind === 'virus')
    text(ctx, `CARDS ${hand.length - virus.length}  ·  VIRUSES ${virus.length}`, x + 10, 141, 8, p.accentDark, 600)
  })

  panel(ctx, 22, 154, 596, 106, p.felt, p.accentDark)
  text(ctx, game.trick.length ? 'CURRENT TRICK' : game.lastTrick.length ? 'LAST TRICK' : 'THE TABLE', 320, 174, 9, '#e8e2d3', 700, 'center')
  const plays = game.trick.length ? game.trick : game.lastTrick
  const positions = [106, 248, 390, 532]
  plays.forEach((play, index) => {
    const x = positions[index] - 25
    const canceled = game.lastOutcome?.canceledPlayerIds.includes(play.playerId) && !game.trick.length
    drawCard(
      ctx,
      play.card,
      x,
      181,
      50,
      56,
      p,
      view.settings.theme,
      true,
      false,
      Boolean(canceled || play.destroyed),
    )
    if (play.card.kind === 'joker' && play.copiedValue !== undefined) {
      text(ctx, `=${play.copiedValue}`, x + 25, 232, 9, p.accent, 700, 'center')
    }
    text(ctx, playerName(game.players, play.playerId).slice(0, 12), x + 25, 250, 8, '#f3eddf', 600, 'center')
  })
  for (let index = plays.length; index < 4; index += 1) {
    ctx.strokeStyle = '#73907a'
    ctx.strokeRect(positions[index] - 25, 181, 50, 56)
  }

  if (pendingOutcome && game.lastOutcome) {
    const outcome = game.lastOutcome
    let resultText = outcome.canceled
      ? 'Trick canceled — no winner.'
      : `${playerName(game.players, outcome.winnerId)} wins · ${outcome.highestValue} high / ${outcome.lowestValue} low${outcome.hierarchyReversed ? ' · REVERSED' : ''}`
    if (outcome.exposedPlayerIds.length) {
      resultText += ` · Exposed: ${outcome.exposedPlayerIds.map((id) => playerName(game.players, id)).join(', ')}`
    }
    text(ctx, resultText, 320, 270, 10, p.ink, 600, 'center')
    const eventLine = outcome.virusEvents.length
      ? formatVirusEvent(outcome.virusEvents[0], game.players)
      : 'No Virus movement.'
    text(ctx, eventLine.slice(0, 84), 320, 284, 8, p.muted, 400, 'center')
  } else {
    if (game.phase === 'playing' && game.currentPlayerId !== game.players[0].id) {
      text(ctx, `Current turn: ${playerName(game.players, game.currentPlayerId)}`, 320, 286, 9, p.muted, 500, 'center')
    }
  }

  const you = game.players[0]
  text(ctx, `${you.name} (YOU)`, 24, 325, 10, p.ink, 700)
  text(ctx, scoreLine(game, you), 24, 340, 9, p.muted)
  if (view.settings.theme === 'victorian') {
    const held = game.players.flatMap((player) =>
      game.hands[player.id].filter((item) => item.kind === 'virus'),
    )
    const specimenText = SPECIMENS.map((specimen) => {
      const count = held.filter((virus) => specimenFormForId(virus.id) === specimen.id).length
      return `${specimen.label[0].toUpperCase()}${count}`
    }).join('  ')
    text(ctx, `SPECIMENS  ${specimenText}`, 616, 340, 8, p.accentDark, 600, 'right')
  }
  addGameControls(ctx, view, p, controls, game, pendingOutcome)
}

function scoreboard(
  ctx: CanvasRenderingContext2D,
  game: GameState,
  p: Palette,
  winnerIds: readonly string[] = [],
  y = 170,
): void {
  game.players.forEach((player, index) => {
    const rowY = y + index * 46
    const winner = winnerIds.includes(player.id)
    panel(ctx, 40, rowY, 560, 39, winner ? p.accentDark : p.panel, winner ? p.accent : p.line)
    text(ctx, `${winner ? '★ ' : ''}${player.name}`, 54, rowY + 24, 12, winner ? '#fffdf5' : p.ink, 700)
    text(ctx, scoreLine(game, player), 586, rowY + 24, 10, winner ? '#fffdf5' : p.muted, 500, 'right')
  })
}

function endgameScreen(
  ctx: CanvasRenderingContext2D,
  view: LauncherView,
  p: Palette,
  controls: LauncherControl[],
  game: GameState,
): void {
  background(ctx, p)
  header(ctx, view, p, controls, true)
  if (game.phase === 'round-complete') {
    text(ctx, `ROUND ${game.roundNumber} COMPLETE`, 40, 84, 10, p.accentDark, 700)
    text(ctx, 'Shuffle up.', 40, 120, 27, p.ink, 700)
    wrapText(ctx, 'All play cards return to the deck. Virus cards stay with their owners.', 40, 145, 500, 17, p.muted, 12)
    scoreboard(ctx, game, p, [], 169)
    text(ctx, `NEXT ROUND DEBUG · ${debugAbilityLabel(game.debugVirusAbility)}`, 40, 365, 9, p.accentDark, 700)
    button(ctx, controls, view, p, 'debug-ability-prev', '−', 332, 346, 36, 27, 'debug-ability:prev')
    button(ctx, controls, view, p, 'debug-ability-next', '+', 374, 346, 36, 27, 'debug-ability:next')
    button(ctx, controls, view, p, 'next-round', `DEAL ROUND ${game.roundNumber + 1}  →`, 374, 382, 226, 42, 'next-round')
    text(ctx, 'Press A / Cross to continue.', 40, 407, 9, p.muted)
  } else {
    const winners = game.winnerIds.map((id) => playerName(game.players, id))
    text(ctx, 'GAME OVER', 40, 84, 10, p.accentDark, 700)
    text(ctx, winners.length === 1 ? `${winners[0]} wins.` : 'A shared victory.', 40, 120, 27, p.ink, 700)
    wrapText(ctx, `${winners.join(' & ')} claimed the table after ${game.totalTricksPlayed} tricks.`, 40, 145, 540, 17, p.muted, 12)
    scoreboard(ctx, game, p, game.winnerIds, 169)
    button(ctx, controls, view, p, 'play-again', 'PLAY AGAIN  ↗', 414, 382, 186, 42, 'play-again')
  }
}

function drawCardBack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  p: Palette,
): void {
  ctx.fillStyle = p.accentDark
  ctx.fillRect(x, y, width, height)
  ctx.strokeStyle = p.accent
  ctx.lineWidth = 1
  ctx.strokeRect(x + 2, y + 2, width - 4, height - 4)
  ctx.beginPath()
  ctx.moveTo(x + 5, y + 7)
  ctx.lineTo(x + width - 5, y + height - 7)
  ctx.moveTo(x + width - 5, y + 7)
  ctx.lineTo(x + 5, y + height - 7)
  ctx.stroke()
  text(ctx, '•', x + width / 2, y + height / 2 + 5, 11, p.accent, 700, 'center')
}

function handMapScreen(
  ctx: CanvasRenderingContext2D,
  view: LauncherView,
  p: Palette,
  controls: LauncherControl[],
  game: GameState,
): void {
  background(ctx, p)
  header(ctx, view, p, controls, true)
  text(ctx, 'HANDS AT THE TABLE', 24, 62, 10, p.accentDark, 700)
  text(ctx, 'Card values stay hidden; Virus positions are visible.', 24, 80, 11, p.muted)

  game.players.forEach((player, rowIndex) => {
    const rowY = 88 + rowIndex * 81
    const hand = game.hands[player.id]
    panel(ctx, 22, rowY, 596, 73, p.panel, p.line)
    text(
      ctx,
      `${player.name}${game.currentPlayerId === player.id ? '  ·  TURN' : ''}${game.leaderPlayerId === player.id ? '  ·  LEADS' : ''}`,
      32,
      rowY + 23,
      10,
      p.ink,
      700,
    )
    const virusCount = hand.filter((item) => item.kind === 'virus').length
    text(ctx, `${hand.length} cards · ${virusCount} Viruses`, 32, rowY + 43, 8, p.muted)

    const gap = 4
    const availableWidth = 432
    const cardWidth = Math.min(40, Math.floor((availableWidth - (hand.length - 1) * gap) / hand.length))
    const totalWidth = hand.length * cardWidth + Math.max(0, hand.length - 1) * gap
    let x = 176 + (availableWidth - totalWidth) / 2
    for (const [index, item] of hand.entries()) {
      const cardY = rowY + 7
      if (item.kind === 'virus') {
        drawVirus(ctx, item, x, cardY, cardWidth, 52, p, view.settings.theme)
      } else {
        drawCardBack(ctx, x, cardY, cardWidth, 52, p)
      }
      text(ctx, String(index + 1), x + cardWidth / 2, rowY + 68, 7, p.muted, 500, 'center')
      x += cardWidth + gap
    }
  })

  text(ctx, 'Y / △ toggles this map · B / Escape returns to the game', 320, 433, 9, p.muted, 500, 'center')
  button(ctx, controls, view, p, 'hands-close', 'BACK  ·  B', 24, 421, 112, 31, 'close-overlay')
}

function virusMovementScreen(
  ctx: CanvasRenderingContext2D,
  view: LauncherView,
  p: Palette,
  controls: LauncherControl[],
  game: GameState,
): void {
  const outcome = game.lastOutcome
  if (!outcome) return

  background(ctx, p)
  header(ctx, view, p, controls, true)
  text(ctx, 'VIRUS MOVEMENT', 24, 62, 10, p.accentDark, 700)
  const eventSummary = outcome.virusEvents.map((event) => formatVirusEvent(event, game.players)).join(' · ')
  const rowsStartY = wrapText(ctx, eventSummary, 24, 82, 592, 12, p.muted, 9) + 2
  const rowHeight = 70
  const cardWidth = 30
  const cardHeight = 44
  const cardStep = 36
  const firstCardX = 174
  const progress = Math.min(1, Math.max(0, (Date.now() - view.movementReplayStartedAt) / 1100))
  const easedProgress = 1 - (1 - progress) ** 3
  const before = layoutHandPositions(game.players.map((player) => outcome.handsBefore[player.id] ?? []))
  const after = layoutHandPositions(
    game.players.map((player) =>
      game.hands[player.id].map((item) => ({
        id: item.id,
        active: item.kind === 'virus' && item.active,
      })),
    ),
  )
  const kinds = new Map(
    game.players.flatMap((player) =>
      (outcome.handsBefore[player.id] ?? []).map((item) => [item.id, item.kind] as const),
    ),
  )

  game.players.forEach((player, rowIndex) => {
    const rowY = rowsStartY + rowIndex * rowHeight
    panel(ctx, 22, rowY, 596, 62, p.panel, p.line)
    text(ctx, player.name, 32, rowY + 25, 10, p.ink, 700)
    text(ctx, `${outcome.handsBefore[player.id]?.length ?? 0} → ${game.hands[player.id].length} cards`, 32, rowY + 44, 8, p.muted)
  })

  for (const [id, kind] of kinds) {
    const from = before.get(id)
    const to = after.get(id)
    if (!from || !to) continue
    const fromX = firstCardX + from.index * cardStep
    const fromY = rowsStartY + from.row * rowHeight + 10
    const toX = firstCardX + to.index * cardStep
    const toY = rowsStartY + to.row * rowHeight + 10
    const x = fromX + (toX - fromX) * easedProgress
    const y = fromY + (toY - fromY) * easedProgress
    if (kind === 'virus') {
      drawVirus(
        ctx,
        { id, active: progress < 1 ? from.active : to.active },
        x,
        y,
        cardWidth,
        cardHeight,
        p,
        view.settings.theme,
      )
    } else {
      drawCardBack(ctx, x, y, cardWidth, cardHeight, p)
    }
  }

  text(ctx, 'Cards and Viruses move from their pre-resolution slots to their final positions.', 320, 405, 9, p.muted, 500, 'center')
  button(ctx, controls, view, p, 'virus-replay-back', 'BACK  ·  B', 24, 421, 112, 31, 'close-virus-replay')
  button(ctx, controls, view, p, 'virus-replay-again', 'REPLAY', 500, 421, 116, 31, 'replay-virus-movement')
}

function rulesScreen(
  ctx: CanvasRenderingContext2D,
  view: LauncherView,
  p: Palette,
  controls: LauncherControl[],
): void {
  background(ctx, p)
  panel(ctx, 18, 18, 604, 444, p.panel, p.line)
  const page = RULE_PAGES[view.rulesPage] ?? RULE_PAGES[0]
  text(ctx, `HOW TO PLAY  ·  ${view.rulesPage + 1}/${RULE_PAGES.length}`, 36, 48, 10, p.accentDark, 700)
  text(ctx, page.title, 36, 78, 22, p.ink, 700)
  let y = 110
  for (const line of page.lines) {
    y = wrapText(ctx, `• ${line}`, 40, y, 552, 16, p.ink, 12) + 10
  }
  button(ctx, controls, view, p, 'rules-close', 'BACK  ·  B', 36, 414, 112, 31, 'close-overlay')
  button(ctx, controls, view, p, 'rules-prev', '← PREVIOUS', 364, 414, 112, 31, 'rules:prev', false, view.rulesPage === 0)
  button(ctx, controls, view, p, 'rules-next', 'NEXT →', 484, 414, 112, 31, 'rules:next', false, view.rulesPage === RULE_PAGES.length - 1)
}

function logScreen(
  ctx: CanvasRenderingContext2D,
  view: LauncherView,
  p: Palette,
  controls: LauncherControl[],
  game: GameState,
): void {
  background(ctx, p)
  panel(ctx, 18, 18, 604, 444, p.panel, p.line)
  text(ctx, 'GAME LOG', 36, 48, 10, p.accentDark, 700)
  text(ctx, 'The latest table events', 36, 75, 20, p.ink, 700)
  const pageSize = 12
  const pageCount = Math.max(1, Math.ceil(game.log.length / pageSize))
  const page = Math.max(0, Math.min(view.logPage, pageCount - 1))
  const end = game.log.length - page * pageSize
  const entries = game.log.slice(Math.max(0, end - pageSize), end)
  let y = 103
  for (const entry of [...entries].reverse()) {
    const label = entry.trick ? `R${entry.round} T${entry.trick}` : `ROUND ${entry.round}`
    text(ctx, label, 40, y, 8, p.accentDark, 700)
    y = wrapText(ctx, entry.text, 115, y, 475, 14, p.ink, 10) + 6
  }
  button(ctx, controls, view, p, 'log-close', 'BACK  ·  B', 36, 414, 112, 31, 'close-overlay')
  button(ctx, controls, view, p, 'log-older', '← OLDER', 364, 414, 112, 31, 'log:older', false, page >= pageCount - 1)
  button(ctx, controls, view, p, 'log-newer', 'NEWER →', 484, 414, 112, 31, 'log:newer', false, page === 0)
  text(ctx, `${page + 1} / ${pageCount}`, 320, 434, 9, p.muted, 500, 'center')
}

function nameScreen(
  ctx: CanvasRenderingContext2D,
  view: LauncherView,
  p: Palette,
  controls: LauncherControl[],
): void {
  background(ctx, p)
  panel(ctx, 18, 18, 604, 444, p.panel, p.line)
  text(ctx, 'PLAYER NAME', 36, 48, 10, p.accentDark, 700)
  text(ctx, view.settings.name || 'You', 36, 82, 23, p.ink, 700)
  text(ctx, 'Choose a key or type on a connected keyboard.', 36, 108, 11, p.muted)
  const keys = 'ABCDEFGHIJKLMN OPQRSTUVWXYZ'.replaceAll(' ', '')
  const keyWidth = 47
  const keyGap = 9
  const columns = 8
  for (let index = 0; index < keys.length; index += 1) {
    const x = 42 + (index % columns) * (keyWidth + keyGap)
    const y = 136 + Math.floor(index / columns) * 42
    const key = keys[index]
    button(ctx, controls, view, p, `name-key-${key}`, key, x, y, keyWidth, 34, `name:char:${key}`)
  }
  button(ctx, controls, view, p, 'name-space', 'SPACE', 42, 305, 92, 34, 'name:space')
  button(ctx, controls, view, p, 'name-backspace', '⌫ DELETE', 143, 305, 112, 34, 'name:backspace')
  button(ctx, controls, view, p, 'name-clear', 'CLEAR', 264, 305, 84, 34, 'name:clear')
  button(ctx, controls, view, p, 'name-done', 'DONE', 442, 360, 154, 38, 'close-overlay')
}

export function renderLauncher(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  view: LauncherView,
): LauncherControl[] {
  const p = palette(view.settings.theme)
  const controls: LauncherControl[] = []
  ctx.save()
  ctx.scale(width / 640, height / 480)

  if (view.overlay === 'rules') {
    rulesScreen(ctx, view, p, controls)
  } else if (view.overlay === 'log' && view.game) {
    logScreen(ctx, view, p, controls, view.game)
  } else if (view.overlay === 'hands' && view.game) {
    handMapScreen(ctx, view, p, controls, view.game)
  } else if (view.overlay === 'virus-replay' && view.game) {
    virusMovementScreen(ctx, view, p, controls, view.game)
  } else if (view.overlay === 'name') {
    nameScreen(ctx, view, p, controls)
  } else if (!view.game) {
    setupScreen(ctx, view, p, controls)
  } else {
    const pendingOutcome = Boolean(view.game.lastOutcome && view.game.totalTricksPlayed > view.seenTrick)
    if (pendingOutcome) {
      gameScreen(ctx, view, p, controls, view.game)
      const outcome = view.game.lastOutcome
      if (outcome && outcome.virusEvents.length > 0) {
        const firstEv = outcome.virusEvents[0]
        const evForm = specimenFormForId(firstEv.virusId)
        const evSpec = SPECIMENS.find((entry) => entry.id === evForm) ?? SPECIMENS[0]
        drawRetroLightningOverlay(ctx, evForm, evSpec.color, Date.now())
      }
    }
    else if (view.game.phase === 'round-complete' || view.game.phase === 'game-over') {
      endgameScreen(ctx, view, p, controls, view.game)
    } else gameScreen(ctx, view, p, controls, view.game)
  }

  if (view.saveNotice && view.game) {
    text(ctx, view.saveNotice, 320, 465, 9, p.danger, 600, 'center')
  }

  ctx.restore()
  return controls.filter((control) => !control.disabled)
}
