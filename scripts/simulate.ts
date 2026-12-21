import { writeFileSync } from 'node:fs'
import { BOTS } from '../src/sim/bots.ts'
import { formatSummary, simulate } from '../src/sim/simulate.ts'

function readArgs(argv: string[]): Map<string, string> {
  const args = new Map<string, string>()
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index].startsWith('--')) args.set(argv[index].slice(2), argv[index + 1] ?? '')
  }
  return args
}

const args = readArgs(process.argv.slice(2))
if (args.has('help')) {
  console.log(`Usage: npm run simulate -- [--games 1000] [--seed 1] [--bots random,lowest,highest,virus-aware] [--max-rounds 100] [--json out.json]
       npm run simulate -- --self-play <bot|all> [--games 1000]
Bots: ${Object.keys(BOTS).join(', ')}
Bots are assigned to seats in order (fewer than 4 repeat) and rotated every game.`)
  process.exit(0)
}

const selfPlay = args.get('self-play')
if (selfPlay !== undefined) {
  const names = selfPlay === 'all' ? ['collector', 'purger', 'strategist'] : [selfPlay]
  for (const name of names) {
    const mirror = simulate({
      games: Number(args.get('games') ?? 1000),
      seed: Number(args.get('seed') ?? 1),
      botNames: [name],
      maxRounds: Number(args.get('max-rounds') ?? 100),
    })
    console.log(`=== Self-play: four ${name} bots ===\n${formatSummary(mirror)}\n`)
    if (mirror.winConditions.error > 0) process.exitCode = 1
  }
  process.exit(process.exitCode ?? 0)
}

const summary = simulate({
  games: Number(args.get('games') ?? 1000),
  seed: Number(args.get('seed') ?? 1),
  botNames: (args.get('bots') ?? 'random').split(',').map((name) => name.trim()),
  maxRounds: Number(args.get('max-rounds') ?? 100),
})

console.log(formatSummary(summary))
const jsonPath = args.get('json')
if (jsonPath) writeFileSync(jsonPath, JSON.stringify(summary, null, 2))
if (summary.winConditions.error > 0) process.exitCode = 1
