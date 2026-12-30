import { expect, test, type Page } from '@playwright/test'

const themes = [
  { id: 'victorian', label: 'Victorian' },
  { id: 'dossier', label: 'Dossier' },
  { id: 'classic', label: 'Classic' },
] as const

const viewports = [
  { name: 'desktop', width: 1280, height: 900 },
  { name: 'mobile', width: 375, height: 812 },
] as const

async function expectNoPageOverflow(page: Page) {
  const widths = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
  }))
  expect(widths.document).toBeLessThanOrEqual(widths.viewport)
}

async function expectKeyboardFocus(page: Page, selector: string) {
  const target = page.locator(selector)
  let focused = false
  for (let index = 0; index < 30; index += 1) {
    await page.keyboard.press('Tab')
    focused = await target.evaluate((element) => document.activeElement === element)
    if (focused) break
  }

  expect(focused).toBe(true)
  await expect(target).toHaveCSS('outline-style', 'solid')
  await expect(target).toHaveCSS('outline-width', '2px')
}

for (const theme of themes) {
  for (const viewport of viewports) {
    test(`${theme.label} setup and hand work at ${viewport.name} width`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.goto('/')

      const themeGroup = page.getByRole('group', { name: 'Theme' })
      await themeGroup.getByRole('button', { name: theme.label }).click()
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme.id)
      await expect(themeGroup.getByRole('button', { name: theme.label })).toHaveAttribute(
        'aria-pressed',
        'true',
      )

      await expectKeyboardFocus(page, 'button.primary-button')
      await page.getByRole('button', { name: 'Deal the cards' }).click()

      await expect(page.getByRole('region', { name: 'Game table' })).toBeVisible()
      await expect(page.getByRole('img', { name: /Virus/ })).toHaveCount(4)
      if (theme.id === 'victorian') {
        const layout = page.locator('.game-layout--victorian')
        const columnCount = await layout.evaluate((element) =>
          getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length,
        )
        expect(columnCount).toBe(viewport.width > 1120 ? 3 : 1)
        await expect(page.locator('.active-hand-section.is-current-turn')).toBeVisible()
      }
      await expectNoPageOverflow(page)

      const legalCard = page.locator('button[aria-label^="Play "]:not([disabled])').first()
      await legalCard.click()
      const logName = theme.id === 'victorian' ? 'Experiment Log' : 'Game log'
      await expect(page.getByRole('complementary', { name: logName })).toContainText('You played')
      await expectNoPageOverflow(page)
    })
  }
}

test('Victorian number cards show their matching icon and retain the number', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Victorian' }).click()
  await page.getByRole('button', { name: 'Deal the cards' }).click()

  const card = page.locator(
    '.hand-card-button .number-card:not(.number-card--joker):not(.number-card--destroy)',
  ).first()
  await expect(card).toBeVisible()
  const value = Number(await card.locator('.number-card-value').textContent())
  const iconFiles: Record<number, string> = {
    0: 'icon_skull.png',
    1: 'icon_heart.png',
    2: 'icon_brain.png',
    3: 'icon_leaf_sprig.png',
    4: 'icon_brass_gear.png',
    5: 'icon_erlenmeyer_flask.png',
    6: 'icon_microscope.png',
    7: 'icon_test_tube.png',
  }
  const icon = card.locator('.card-engraving--icon')
  await expect(icon).toBeVisible()
  const iconSrc = await icon.getAttribute('src')
  expect(new URL(iconSrc ?? '', page.url()).pathname).toBe(`/assets/icons/${iconFiles[value]}`)
  await expect(page.getByRole('button', { name: `Play ${value}` }).first()).toBeVisible()
})

test('Virus Abilities mode is optional and saves the shared round ability', async ({ page }) => {
  await page.goto('/')
  const abilityMode = page.getByRole('group', { name: 'Virus abilities mode' })
  await expect(abilityMode.getByRole('button', { name: 'Off' })).toHaveAttribute('aria-pressed', 'true')
  await abilityMode.getByRole('button', { name: 'On' }).click()
  await page.getByRole('button', { name: 'Deal the cards' }).click()

  const panel = page.getByRole('region', { name: 'Round Virus ability' })
  await expect(panel).toBeVisible()
  await expect(panel.getByText('SHARED ROUND ABILITY')).toBeVisible()
  await expect.poll(() =>
    page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('reset-protocol-match-v1') ?? '{}')
      return saved.game?.roundVirusAbility
    }),
  ).toMatch(/^(reverse-hierarchy|reset-virus|expose-virus|destroy-own-play)$/)

  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('reset-protocol-match-v1') ?? '{}')
    const game = saved.game
    game.phase = 'playing'
    game.currentPlayerId = 'player-1'
    game.roundVirusAbility = 'reverse-hierarchy'
    game.abilityUsedPlayerIds = []
    const virus = game.hands['player-1'].find((item: { kind: string }) => item.kind === 'virus')
    if (!virus) throw new Error('Expected the saved human hand to have a Virus.')
    virus.active = true
    localStorage.setItem('reset-protocol-match-v1', JSON.stringify(saved))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Resume match' }).click()
  const resumedPanel = page.getByRole('region', { name: 'Round Virus ability' })
  await resumedPanel.getByRole('button', { name: 'Use ability' }).click()
  await expect(resumedPanel).toContainText('You already used this ability this trick.')
  await expect.poll(() =>
    page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('reset-protocol-match-v1') ?? '{}')
      return saved.game.hands['player-1'].find((item: { kind: string }) => item.kind === 'virus')?.active
    }),
  ).toBe(false)
})

test('debug mode forces the selected Virus ability and saves the override', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Debug ability').selectOption('expose-virus')
  await expect(page.getByRole('group', { name: 'Virus abilities mode' }).getByRole('button', { name: 'On' }))
    .toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Deal the cards' }).click()

  const panel = page.getByRole('region', { name: 'Round Virus ability' })
  await expect(panel.getByRole('heading', { name: 'Expose an opponent Virus' })).toBeVisible()
  await expect.poll(() =>
    page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('reset-protocol-match-v1') ?? '{}')
      return [saved.game?.debugVirusAbility, saved.game?.roundVirusAbility]
    }),
  ).toEqual(['expose-virus', 'expose-virus'])
})

test('gamepad directions move focus and select activates the focused control', async ({ page }) => {
  await page.addInitScript(() => {
    const pad = {
      id: 'Mock gamepad',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 })),
      hapticActuators: [],
      vibrationActuator: null,
    }
    Object.defineProperty(window, 'testGamepad', { value: pad })
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [pad],
    })
  })
  await page.goto('/')

  const theme = page.getByRole('group', { name: 'Theme' })
  const victorian = theme.getByRole('button', { name: 'Victorian' })
  const dossier = theme.getByRole('button', { name: 'Dossier' })
  await victorian.focus()

  await page.evaluate(() => {
    const pad = (window as Window & {
      testGamepad: { buttons: Array<{ pressed: boolean }> }
    }).testGamepad
    pad.buttons[15].pressed = true
  })
  await expect(dossier).toBeFocused()
  await page.evaluate(() => {
    const pad = (window as Window & {
      testGamepad: { buttons: Array<{ pressed: boolean }> }
    }).testGamepad
    pad.buttons[15].pressed = false
  })
  await expect(dossier).toHaveCSS('outline-width', '3px')

  await page.evaluate(() => {
    const pad = (window as Window & {
      testGamepad: { buttons: Array<{ pressed: boolean }>; axes: number[] }
    }).testGamepad
    pad.buttons[15].pressed = false
    pad.axes[0] = -0.8
  })
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  await page.evaluate(() => {
    const pad = (window as Window & { testGamepad: { axes: number[] } }).testGamepad
    pad.axes[0] = 0
  })
  await expect(victorian).toBeFocused()

  await page.evaluate(() => {
    const pad = (window as Window & {
      testGamepad: { buttons: Array<{ pressed: boolean }>; axes: number[] }
    }).testGamepad
    pad.axes[0] = 0
    pad.buttons[0].pressed = true
  })
  await expect(victorian).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'victorian')
  const movementMode = page.getByRole('group', { name: 'Virus movement' })
  const allEligible = movementMode.getByRole('button', { name: 'All eligible' })
  await page.evaluate(() => {
    const pad = (window as Window & {
      testGamepad: { buttons: Array<{ pressed: boolean }> }
    }).testGamepad
    pad.buttons[0].pressed = false
    pad.buttons[13].pressed = true
  })
  await expect(allEligible).toBeFocused()
  await page.evaluate(() => {
    const pad = (window as Window & {
      testGamepad: { buttons: Array<{ pressed: boolean }> }
    }).testGamepad
    pad.buttons[13].pressed = false
    pad.buttons[12].pressed = true
  })
  await expect(dossier).toBeFocused()
  await page.evaluate(() => {
    const pad = (window as Window & {
      testGamepad: { buttons: Array<{ pressed: boolean }> }
    }).testGamepad
    pad.buttons[12].pressed = false
  })
  await page.getByRole('button', { name: 'Deal the cards' }).click()
  await expect(page.locator('.gamepad-connected')).toBeVisible()
})

test('a saved match can be resumed after reloading the browser app', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Deal the cards' }).click()
  await expect(page.getByRole('region', { name: 'Game table' })).toBeVisible()
  await expect.poll(() =>
    page.evaluate(() => localStorage.getItem('reset-protocol-match-v1')),
  ).not.toBeNull()

  await page.reload()
  await expect(page.getByText('Match saved')).toBeVisible()
  await expectNoPageOverflow(page)
  await page.getByRole('button', { name: 'Resume match' }).click()
  await expect(page.getByRole('region', { name: 'Game table' })).toBeVisible()
  await expectNoPageOverflow(page)
})

test('an invalid saved match is reported and replaced by starting a new game', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reset-protocol-match-v1', '{')
  })
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('could not be read')

  await page.getByRole('button', { name: 'Deal the cards' }).click()
  await expect(page.getByRole('region', { name: 'Game table' })).toBeVisible()
  await expect.poll(() =>
    page.evaluate(() => JSON.parse(localStorage.getItem('reset-protocol-match-v1') ?? '{}').version),
  ).toBe(1)
})

test('small interface text is enlarged without overflowing on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  const playerNumberSize = await page.locator('.player-number').first().evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize),
  )
  expect(playerNumberSize).toBeGreaterThanOrEqual(11)

  await page.getByRole('button', { name: 'Deal the cards' }).click()
  await expect(page.getByRole('region', { name: 'Game table' })).toBeVisible()
  const seatStatusSize = await page.locator('.seat-status').first().evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize),
  )
  expect(seatStatusSize).toBeGreaterThanOrEqual(10)
  await expectNoPageOverflow(page)
})

test('match replay seeks to prior state without changing the saved live match', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 375, height: 812 })
  await page.addInitScript(() => {
    let value = 17
    Math.random = () => {
      value += 0x6d2b79f5
      let next = value
      next = Math.imul(next ^ (next >>> 15), next | 1)
      next ^= next + Math.imul(next ^ (next >>> 7), next | 61)
      return ((next ^ (next >>> 14)) >>> 0) / 4294967296
    }
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Deal the cards' }).click()
  const firstNumber = page.getByRole('button', { name: /^Play [0-7]$/ }).first()
  await expect(firstNumber).toBeEnabled()
  await firstNumber.click()
  await page.clock.runFor(10_000)
  await expect(page.getByRole('button', { name: /^Continue/ })).toBeVisible()

  const liveSaveBeforeReplay = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('reset-protocol-match-v1') ?? '{}'),
  )
  expect(liveSaveBeforeReplay.game.totalTricksPlayed).toBeGreaterThan(0)

  await page.getByRole('button', { name: 'Replay match', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Match replay controls' })).toBeVisible()
  await page.getByRole('button', { name: 'Go to replay start' }).click()
  await expect(page.locator('.replay-inspector pre')).toContainText('"totalTricksPlayed": 0')
  const slider = page.getByRole('slider', { name: 'Replay checkpoint' })
  expect(Number(await slider.getAttribute('max'))).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Next replay checkpoint' }).click()
  await expect(slider).toHaveValue('1')
  await expectNoPageOverflow(page)

  const liveSaveDuringReplay = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('reset-protocol-match-v1') ?? '{}'),
  )
  expect(liveSaveDuringReplay).toEqual(liveSaveBeforeReplay)
  await page.getByRole('button', { name: 'Return to live match' }).click()

  await page.reload()
  await page.getByRole('button', { name: 'Resume match' }).click()
  await page.getByRole('button', { name: 'Replay match', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Match replay controls' })).toBeVisible()
  const resumedSlider = page.getByRole('slider', { name: 'Replay checkpoint' })
  expect(Number(await resumedSlider.getAttribute('max'))).toBeGreaterThan(0)
})

test('plays through Joker choice, Virus movement, and final-screen actions', async ({ page }) => {
  test.setTimeout(60_000)
  await page.clock.install()
  await page.addInitScript((seed: number) => {
    let value = seed >>> 0
    Math.random = () => {
      value += 0x6d2b79f5
      let next = value
      next = Math.imul(next ^ (next >>> 15), next | 1)
      next ^= next + Math.imul(next ^ (next >>> 7), next | 61)
      return ((next ^ (next >>> 14)) >>> 0) / 4294967296
    }
  }, 1)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await page.getByRole('group', { name: 'Bot difficulty' }).getByRole('button', { name: 'Easy' }).click()
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Victorian' }).click()
  await page.getByRole('button', { name: 'Deal the cards' }).click()

  let sawJokerChoice = false
  let sawVirusMovement = false
  let sawTrickLightning = false
  let sawActiveVirusBlink = false
  let checkedReducedMotion = false
  for (let action = 0; action < 300; action += 1) {
    if (await page.getByRole('button', { name: 'Play again' }).count()) break

    const jokerChoice = page.getByRole('region', { name: 'Joker choice' })
    if (await jokerChoice.count()) {
      sawJokerChoice = true
      await jokerChoice.getByRole('button').first().click()
      continue
    }

    const nextRound = page.getByRole('button', { name: /^Deal round/ })
    if (await nextRound.count()) {
      await nextRound.click()
      continue
    }

    const continueButton = page.getByRole('button', { name: /^Continue/ })
    if (await continueButton.count()) {
      sawVirusMovement ||= (await page.locator('.virus-events li').count()) > 0
      const lightning = page.locator('.trick-lightning')
      const activeVirusEyes = page.locator(
        '.game-hand .virus-card--active .specimen-eyes, .opponents-row .opponent-hand .mini-virus.is-active .specimen-eyes',
      )
      if (await lightning.count()) {
        sawTrickLightning = true
        if (!checkedReducedMotion) {
          await expect(page.locator('.trick-lightning-bolt')).toHaveCSS(
            'animation-name',
            'trick-lightning-flash',
          )
          await expect(page.locator('.trick-play.is-winner .played-card')).toHaveCSS(
            'animation-name',
            'victorian-winner-confirm',
          )
        }
      }
      if (await activeVirusEyes.count()) {
        sawActiveVirusBlink = true
        if (!checkedReducedMotion) {
          await expect(activeVirusEyes.first()).toHaveCSS('animation-name', 'specimen-eye-blink')
        }
      }
      if (!checkedReducedMotion && await lightning.count() && await activeVirusEyes.count()) {
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await expect(page.locator('.trick-lightning-bolt')).toHaveCSS('animation-name', 'none')
        await expect(page.locator('.trick-play.is-winner .played-card')).toHaveCSS(
          'animation-name',
          'none',
        )
        await expect(activeVirusEyes.first()).toHaveCSS('animation-name', 'none')
        checkedReducedMotion = true
      }
      await continueButton.click()
      continue
    }

    const legalCard = page.locator('button[aria-label^="Play "]:not([disabled])').first()
    if (await legalCard.count()) {
      await legalCard.click()
      continue
    }

    await page.clock.runFor(1_000)
  }

  const playAgain = page.getByRole('button', { name: 'Play again' })
  await expect(playAgain).toBeVisible()
  expect(sawJokerChoice).toBe(true)
  expect(sawVirusMovement).toBe(true)
  expect(sawTrickLightning).toBe(true)
  expect(sawActiveVirusBlink).toBe(true)
  expect(checkedReducedMotion).toBe(true)
  await expect(page.getByRole('region', { name: 'Game score' })).toBeVisible()
  await page.getByRole('button', { name: 'Replay match', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Match replay controls' })).toBeVisible()
  await page.getByRole('button', { name: 'Go to replay start' }).click()
  await expect(page.locator('.replay-inspector pre')).toContainText('"totalTricksPlayed": 0')
  await page.getByRole('button', { name: 'Return to live match' }).click()

  const gameLog = page.getByRole('button', { name: 'Game log' })
  await expect(gameLog).toHaveAttribute('aria-expanded', 'true')
  await gameLog.click()
  await expect(gameLog).toHaveAttribute('aria-expanded', 'false')
  await gameLog.click()
  await expect(gameLog).toHaveAttribute('aria-expanded', 'true')

  const rules = page.locator('details.rules-section')
  await rules.locator('summary').click()
  await expect(rules).toHaveAttribute('open', '')

  await page.setViewportSize({ width: 375, height: 812 })
  await expectNoPageOverflow(page)
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  await expectKeyboardFocus(page, '.endgame-content--final > .primary-button')

  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Ready to play?' })).toBeVisible()
})

test('optional Destroy mode removes an opponent play before resolution', async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: 375, height: 812 })
  await page.addInitScript(() => {
    let value = 3
    Math.random = () => {
      value += 0x6d2b79f5
      let next = value
      next = Math.imul(next ^ (next >>> 15), next | 1)
      next ^= next + Math.imul(next ^ (next >>> 7), next | 61)
      return ((next ^ (next >>> 14)) >>> 0) / 4294967296
    }
  })
  await page.goto('/')
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Victorian' }).click()
  await page.getByRole('group', { name: 'Destroy card mode' }).getByRole('button', { name: 'On' }).click()
  await expect(page.getByRole('group', { name: 'Destroy card mode' }).getByRole('button', { name: 'On' }))
    .toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Deal the cards' }).click()
  await page.clock.runFor(1)

  const destroyCard = page.getByRole('button', { name: 'Play Destroy card' })
  await expect(destroyCard).toBeEnabled()
  await destroyCard.click()
  await page.clock.runFor(10_000)

  const choice = page.getByRole('region', { name: 'Destroy card choice' })
  await expect(choice).toBeVisible()
  const target = choice.getByRole('button').first()
  await expect(target).toHaveAttribute('aria-label', /^Destroy (Ada|Bram|Cleo)'s/)
  await target.click()
  await expect(page.locator('.trick-play.is-destroyed')).toHaveCount(1)
  await expectNoPageOverflow(page)
})
