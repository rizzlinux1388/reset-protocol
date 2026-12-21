import { writeFileSync } from 'node:fs'
import { tune } from '../src/sim/tune.ts'
import type { TuneKind } from '../src/sim/tune.ts'

const args = new Map<string, string>()
const argv = process.argv.slice(2)
for (let index = 0; index < argv.length; index += 1) {
  if (argv[index].startsWith('--')) args.set(argv[index].slice(2), argv[index + 1] ?? '')
}

if (args.has('help')) {
  console.log(`Usage: npm run tune -- [--bot collector|purger|strategist|tactician] [--iterations 20] [--games 400] [--holdout 1000] [--seed 1] [--gauntlet lowest,random,collector] [--write params.json]
Hill-climbs the bot's scoring parameters against a gauntlet of fixed opponents, then validates on unseen seeds.`)
  process.exit(0)
}

const kind = (args.get('bot') ?? 'collector') as TuneKind
const result = tune({
  kind,
  iterations: Number(args.get('iterations') ?? 20),
  games: Number(args.get('games') ?? 400),
  holdoutGames: Number(args.get('holdout') ?? 1000),
  seed: Number(args.get('seed') ?? 1),
  gauntlet: (args.get('gauntlet') ?? 'lowest,random,collector').split(',').map((name) => name.trim()),
  onProgress: (message) => console.log(message),
})

const pct = (value: number) => `${(value * 100).toFixed(1)}%`
console.log(`\nTuned ${kind}`)
console.log(`  train:   default ${pct(result.trainWinRate.default)} -> best ${pct(result.trainWinRate.best)}`)
console.log(`  holdout: default ${pct(result.holdoutWinRate.default)} -> best ${pct(result.holdoutWinRate.best)}`)
console.log(JSON.stringify(result.best, null, 2))
const out = args.get('write')
if (out) writeFileSync(out, JSON.stringify(result.best, null, 2))
