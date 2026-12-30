# R.E.S.E.T. Protocol

R.E.S.E.T. Protocol is a four-player trick-taking game played solo against three bots, built as a static web app for itch.io.

The rules are documented in [`rules.md`](./rules.md). The TypeScript game engine in `src/game/engine.ts` handles dealing, card legality, trick resolution, Virus movement, round recycling, and win conditions independently of the React UI.

## Development

```sh
npm install
npm run dev
```

With the dev server running, visit `/specimen-prototype.html` to explore the [Victorian specimen card studies](./public/specimen-prototype.html).
Victorian gameplay assigns four Virus cards distinct forms per deal, cycling through five friendly glass-container designs across deals; each card shows its active or dormant state.

Run the game-engine tests, linter, and production build with:

```sh
npm test
npm run lint
npm run build
```

Run the browser smoke suite with:

```sh
npx playwright install chromium
npm run test:e2e
```

The suite checks setup and hand access for every theme at desktop and mobile widths, then plays a seeded game through Joker choice, Virus movement, and the game-over actions.
To run it against an already-running production preview, set `PLAYWRIGHT_BASE_URL`, for example `PLAYWRIGHT_BASE_URL=http://127.0.0.1:4173 npm run test:e2e`.

## Playing

- Optionally enter your name, pick a bot difficulty (Easy/Normal/Hard), and deal the cards.
- Use a connected gamepad's D-pad or left stick to move focus, and A/Cross to activate the focused control.
- Optionally turn on Destroy mode; it replaces one 0 with a card that removes an opponent's play from a trick.
- Optionally turn on Virus Abilities mode; one shared ability is randomly selected each round, and using it turns your leftmost Active Virus Dormant.
- For testing, choose a **Debug ability** in setup or between rounds to force that shared ability; choose **Random** to return to normal selection. Fixing an ability enables Virus Abilities automatically, and the selection is saved with the match.
- Choose your Joker's left/right hand position before your first play of the round; in Destroy mode, that position also applies to the Destroy card.
- Select a legal play card on your turn; bots play automatically. A Joker player chooses its copied value after all four cards are played, and Destroy mode adds a target choice before Joker resolution.
- After the round, all play cards are returned and shuffled; Virus cards and trick-win totals carry over.

## Running with jsgamelauncher on Knulli

The browser game uses React and the DOM, so the launcher uses a separate canvas frontend while sharing the same game engine.

Build the standalone launcher entry before copying the project:

```sh
npm install
npm run build:launcher
```

Copy the project folder to `/userdata/roms/jsgames` on the Knulli device, including `reset-protocol.jsg` and the generated `dist-jsg/main.js` plus `dist-jsg/assets/`. The launcher uses those bundled pixel-art sprites for Virus cards and lightning. The launcher's Knulli system should already be installed and its game list refreshed. The package entry points to the built launcher file; rebuild it after changing launcher source.

On the handheld, use the D-pad or left stick to move, A/Cross to select, and B/Circle or Escape to close an open panel. B/Circle does not exit an active game; use the on-screen **EXIT** control to leave. Press Y/Triangle or choose **HANDS** to see each player's hand order; number/special cards stay face down while Virus positions are visible. After a trick moves a Virus, choose **VIRUS MOVEMENT** to open its animated replay; choose **REPLAY** to run it again or **BACK** to return to the result. Press Y/Triangle, B/Circle, or Escape to close the hands map. The optional player-name editor includes an on-screen keyboard.

Both versions autosave the current match locally. On reopening, choose **Resume** or start a new match; starting a new match replaces the previous save. Browser saves stay in that browser's storage, and launcher saves stay on the device. Confirm launcher persistence by closing and reopening the game on Knulli. Smaller interface labels have been enlarged for readability.

For desktop development of the canvas frontend, run `npm run dev` and open [`/jsg-preview.html`](./jsg-preview.html). This preview page is for testing in a normal browser; jsgamelauncher itself starts the bundle directly.

## Publishing to itch.io

```sh
npm run build:itch
```

Upload `roundabout-itch.zip` as an HTML project and tick "This file will be played in the browser". The build uses relative asset paths, so `index.html` works from the zip root.

## Moving to another computer

Zip the project without `node_modules` (it is large and platform-specific). From the parent folder:

```sh
zip -r cards-rp.zip cards-rp -x "cards-rp/node_modules/*" "cards-rp/dist/*" "cards-rp/.git/*"
```

Drop the `.git` exclusion if you want the history too. On the new computer:

1. Install [Node.js](https://nodejs.org/) (a recent LTS release).
2. Unzip, then run `cd cards-rp && npm install && npm run dev` to play locally.
3. Run `npm run build:itch` to rebuild `roundabout-itch.zip`. This script uses `zip` and `rm`, so on Windows run it from Git Bash or WSL.

To only upload or play the prebuilt game, take `roundabout-itch.zip` alone. Upload it to itch.io, or unzip it and serve it with `npx serve` (browsers block module scripts on `file://`).

## Simulations

Run headless games with bots against the real rules engine:

```bash
npm run simulate -- --games 10000 --seed 1 --bots random,lowest,highest,virus-aware
npm run simulate -- --help
```

- Bots: `random`, `lowest`, `highest`, `virus-aware`, `joker-aware` (add more in `src/sim/bots.ts`).
- Self-play: `npm run simulate -- --self-play collector` (or `all`) fills all four seats with one bot and reports game length, endings, cancel/exposure rates and seat fairness.
- Tuning: `npm run tune -- --bot collector --iterations 30 --games 400 --holdout 1500` hill-climbs the bot's scoring parameters (`GoalParams` in `src/sim/strategy.ts`) against a gauntlet (`--gauntlet lowest,random,collector`), then checks the result on unseen seeds. Add `--write params.json` to save them. Gains are small, so compare holdout rates, not training rates.
- Goal bots (Monte Carlo over unseen cards, see `src/sim/strategy.ts`): `collector` (aim for all 4 Viruses, all Active), `purger` (shed Viruses, win 10 tricks), `strategist` (switches goal by Virus count), `tactician` (collector scoring plus low-card hoarding, triple-seeking and blocking an opponent's winning grab; purges once it holds no Viruses), `quiet-streak` (sheds its Viruses, then avoids winning or receiving one to build the ten-trick quiet streak; in 2000 mixed games it won ~30% and ended ~16% of four-bot mirror games by streak). Summaries also report how often each bot reached zero Viruses and its average and longest quiet streak. In 2000-game mixed tests `collector` wins most (~31%), ahead of `lowest` (~27%), `strategist` (~26%) and `purger` (~16%).
- Bots fill seats in order and rotate each game, so seat bias is averaged out.
- Output: win rate per bot and seat, how games end, average length, and cancel/exposure/transfer rates. Add `--json out.json` to save it.
- Every step checks that all 32 play cards and 4 Viruses are conserved and that each player has a legal card; failures are listed and exit non-zero.
