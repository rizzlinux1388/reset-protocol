import { getBot } from './bots.ts'
import type { Bot } from './bots.ts'
import { runGame } from './runGame.ts'
import type { GameResult, WinCondition } from './runGame.ts'

export interface SimulationOptions {
  games: number
  seed: number
  botNames: string[]
  maxRounds: number
}

export interface SimulationSummary {
  games: number
  botNames: string[]
  winsByBot: Record<string, number>
  gamesByBot: Record<string, number>
  winsBySeat: number[]
  winConditions: Record<WinCondition, number>
  averages: { rounds: number; tricks: number }
  quietByBot: Record<string, { reachedZero: number; streakSum: number; bestStreak: number }>
  perGame: { canceledTricks: number; fullyCanceledTricks: number; exposures: number; transfers: number; resets: number; jokersPlayed: number }
  violations: string[]
}

// Seats rotate each game so no bot benefits from a fixed seat.
export function simulate(options: SimulationOptions): SimulationSummary {
  const bots = Array.from({ length: 4 }, (_, seat) => getBot(options.botNames[seat % options.botNames.length]))
  const summary: SimulationSummary = {
    games: options.games,
    botNames: [...new Set(bots.map((bot) => bot.name))],
    winsByBot: {},
    gamesByBot: {},
    winsBySeat: [0, 0, 0, 0],
    winConditions: { 'all-viruses': 0, 'ten-wins': 0, 'quiet-streak': 0, stalemate: 0, error: 0 },
    averages: { rounds: 0, tricks: 0 },
    quietByBot: {},
    perGame: { canceledTricks: 0, fullyCanceledTricks: 0, exposures: 0, transfers: 0, resets: 0, jokersPlayed: 0 },
    violations: [],
  }

  for (let game = 0; game < options.games; game += 1) {
    const seated: Bot[] = bots.map((_, seat) => bots[(seat + game) % 4])
    const result: GameResult = runGame(seated, { seed: options.seed + game, maxRounds: options.maxRounds })

    for (const bot of seated) summary.gamesByBot[bot.name] = (summary.gamesByBot[bot.name] ?? 0) + 1
    for (const seat of result.winnerSeats) {
      summary.winsBySeat[seat] += 1
      const name = seated[seat].name
      summary.winsByBot[name] = (summary.winsByBot[name] ?? 0) + 1
    }
    seated.forEach((bot, seat) => {
      const quiet = (summary.quietByBot[bot.name] ??= { reachedZero: 0, streakSum: 0, bestStreak: 0 })
      if (result.reachedZeroBySeat[seat]) quiet.reachedZero += 1
      quiet.streakSum += result.maxStreakBySeat[seat]
      quiet.bestStreak = Math.max(quiet.bestStreak, result.maxStreakBySeat[seat])
    })
    summary.winConditions[result.winCondition] += 1
    summary.averages.rounds += result.rounds
    summary.averages.tricks += result.tricks
    for (const key of Object.keys(summary.perGame) as Array<keyof SimulationSummary['perGame']>) {
      summary.perGame[key] += result[key]
    }
    if (result.violations.length > 0 && summary.violations.length < 10) {
      summary.violations.push(`seed ${options.seed + game}: ${result.violations[0]}`)
    }
  }

  summary.averages.rounds /= options.games
  summary.averages.tricks /= options.games
  for (const key of Object.keys(summary.perGame) as Array<keyof SimulationSummary['perGame']>) {
    summary.perGame[key] /= options.games
  }
  return summary
}

export function formatSummary(summary: SimulationSummary): string {
  const pct = (value: number) => `${((value / summary.games) * 100).toFixed(1)}%`
  const lines = [`Games: ${summary.games}`, '', 'Win rate by bot (per seat played):']
  for (const name of summary.botNames) {
    const wins = summary.winsByBot[name] ?? 0
    const played = summary.gamesByBot[name] ?? 1
    lines.push(`  ${name.padEnd(14)} ${wins} wins  ${((wins / played) * 100).toFixed(1)}%`)
  }
  lines.push('', 'Quiet streak (per seat played): reached zero Viruses / avg best streak / longest')
  for (const name of summary.botNames) {
    const quiet = summary.quietByBot[name]
    const played = summary.gamesByBot[name] ?? 1
    lines.push(`  ${name.padEnd(14)} ${((quiet.reachedZero / played) * 100).toFixed(1)}%  ${(quiet.streakSum / played).toFixed(2)}  ${quiet.bestStreak}`)
  }
  lines.push('', 'Wins by seat: ' + summary.winsBySeat.map((wins, seat) => `S${seat + 1} ${pct(wins)}`).join('  '))
  lines.push('', 'How games ended:')
  for (const [condition, count] of Object.entries(summary.winConditions)) {
    lines.push(`  ${condition.padEnd(14)} ${pct(count)}`)
  }
  lines.push(
    '',
    `Average rounds ${summary.averages.rounds.toFixed(1)}, tricks ${summary.averages.tricks.toFixed(1)}`,
    'Per game: ' + Object.entries(summary.perGame).map(([key, value]) => `${key} ${value.toFixed(2)}`).join(', '),
  )
  if (summary.violations.length > 0) {
    lines.push('', 'Invariant/engine failures:', ...summary.violations.map((line) => `  ${line}`))
  }
  return lines.join('\n')
}
