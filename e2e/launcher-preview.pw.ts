import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

async function canvasChecksum(page: import('@playwright/test').Page): Promise<number> {
  return page.locator('#game-canvas').evaluate((element) => {
    const canvas = element as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context is unavailable.')
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    let checksum = 0
    for (let index = 0; index < pixels.length; index += 4) {
      checksum = (checksum + pixels[index] * 3 + pixels[index + 1] * 5 + pixels[index + 2] * 7) % 2_147_483_647
    }
    return checksum
  })
}

test('file-opened preview explains that it must be served by Vite', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.goto(pathToFileURL(resolve('jsg-preview.html')).href)

  await expect(page.getByRole('heading', { name: 'Serve this preview with Vite' })).toBeVisible()
  expect(pageErrors).toEqual([])
})

test('canvas launcher renders and starts from gamepad input', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 })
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
    Object.defineProperty(window, 'launcherTestPad', { value: pad })
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [pad],
    })
  })
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.goto('/jsg-preview.html')

  const canvas = page.locator('#game-canvas')
  await expect(canvas).toBeVisible()
  await expect.poll(() => canvasChecksum(page)).not.toBe(0)
  const setupChecksum = await canvasChecksum(page)

  await page.mouse.click(596, 18)
  await expect.poll(() => canvasChecksum(page)).not.toBe(setupChecksum)
  await page.keyboard.press('Escape')
  await expect.poll(() => canvasChecksum(page)).toBe(setupChecksum)

  await page.mouse.click(228, 184)
  await expect.poll(() => canvasChecksum(page)).not.toBe(setupChecksum)
  const nameScreenChecksum = await canvasChecksum(page)
  await page.mouse.click(65, 153)
  await expect.poll(() => canvasChecksum(page)).not.toBe(nameScreenChecksum)
  const typedNameChecksum = await canvasChecksum(page)
  expect(typedNameChecksum).not.toBe(nameScreenChecksum)
  await page.mouse.click(519, 379)
  await expect.poll(() => canvasChecksum(page)).not.toBe(typedNameChecksum)
  await page.mouse.click(560, 310)
  await page.mouse.click(232, 357)
  const configuredChecksum = await canvasChecksum(page)
  expect(configuredChecksum).not.toBe(setupChecksum)

  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[13].pressed = true
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[13].pressed = false
  })
  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[0].pressed = true
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[0].pressed = false
  })

  await expect.poll(() => canvasChecksum(page)).not.toBe(configuredChecksum)
  await page.waitForTimeout(400)
  await expect.poll(() =>
    page.evaluate(() => JSON.parse(localStorage.getItem('reset-protocol-match-v1') ?? '{}').game?.virusAbilitiesEnabled),
  ).toBe(true)
  await expect.poll(() =>
    page.evaluate(() => {
      const game = JSON.parse(localStorage.getItem('reset-protocol-match-v1') ?? '{}').game
      return [game?.debugVirusAbility, game?.roundVirusAbility]
    }),
  ).toEqual(['reverse-hierarchy', 'reverse-hierarchy'])
  const gameChecksum = await canvasChecksum(page)
  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[1].pressed = true
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[1].pressed = false
  })
  await expect.poll(() => canvasChecksum(page)).not.toBe(configuredChecksum)

  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[3].pressed = true
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[3].pressed = false
  })
  await expect.poll(() => canvasChecksum(page)).not.toBe(gameChecksum)
  const handMapChecksum = await canvasChecksum(page)
  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[1].pressed = true
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[1].pressed = false
  })
  await expect.poll(() => canvasChecksum(page)).not.toBe(handMapChecksum)
  const boardChecksum = await canvasChecksum(page)
  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[0].pressed = true
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    const pad = (window as Window & {
      launcherTestPad: { buttons: Array<{ pressed: boolean }> }
    }).launcherTestPad
    pad.buttons[0].pressed = false
  })
  await expect.poll(() => canvasChecksum(page)).not.toBe(boardChecksum)
  expect(pageErrors).toEqual([])
})

test('launcher offers to resume the autosaved match after reload', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 })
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
    Object.defineProperty(window, 'launcherTestPad', { value: pad })
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [pad],
    })
  })
  await page.goto('/jsg-preview.html')
  const setupChecksum = await canvasChecksum(page)

  await page.evaluate(() => {
    (window as Window & { launcherTestPad: { buttons: Array<{ pressed: boolean }> } })
      .launcherTestPad.buttons[0].pressed = true
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    (window as Window & { launcherTestPad: { buttons: Array<{ pressed: boolean }> } })
      .launcherTestPad.buttons[0].pressed = false
  })
  await expect.poll(() => canvasChecksum(page)).not.toBe(setupChecksum)
  await expect.poll(() =>
    page.evaluate(() => localStorage.getItem('reset-protocol-match-v1')),
  ).not.toBeNull()

  await page.reload()
  const resumePromptChecksum = await canvasChecksum(page)
  expect(resumePromptChecksum).not.toBe(setupChecksum)
  await page.evaluate(() => {
    (window as Window & { launcherTestPad: { buttons: Array<{ pressed: boolean }> } })
      .launcherTestPad.buttons[0].pressed = true
  })
  await page.waitForTimeout(100)
  await page.evaluate(() => {
    (window as Window & { launcherTestPad: { buttons: Array<{ pressed: boolean }> } })
      .launcherTestPad.buttons[0].pressed = false
  })
  await expect.poll(() => canvasChecksum(page)).not.toBe(resumePromptChecksum)
})
