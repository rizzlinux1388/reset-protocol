import { useEffect, useState } from 'react'

type Direction = 'up' | 'down' | 'left' | 'right'

const AXIS_THRESHOLD = 0.55
const DIRECTION_REPEAT_DELAY_MS = 350
const DIRECTION_REPEAT_INTERVAL_MS = 150
const GAMEPAD_FOCUS_CLASS = 'gamepad-focus'
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

function getFocusableElements(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)].filter((element) =>
    element.tabIndex >= 0
    && !element.matches(':disabled')
    && !element.closest('[aria-hidden="true"], [inert]')
    && element.getClientRects().length > 0
    && window.getComputedStyle(element).visibility !== 'hidden',
  )
}

function focusWithGamepad(element: HTMLElement | undefined): void {
  document.querySelectorAll(`.${GAMEPAD_FOCUS_CLASS}`).forEach((focused) =>
    focused.classList.remove(GAMEPAD_FOCUS_CLASS),
  )
  if (!element) return
  element.classList.add(GAMEPAD_FOCUS_CLASS)
  element.focus()
}

function focusFirstControl(elements: HTMLElement[]): HTMLElement | undefined {
  const primaryContent = document.querySelector('.setup-content, .game-content, .endgame-content')
  const initialTarget = elements.find((element) => primaryContent?.contains(element)) ?? elements[0]
  focusWithGamepad(initialTarget)
  return initialTarget
}

function moveFocus(direction: Direction): void {
  const elements = getFocusableElements()
  const activeElement = document.activeElement
  const current = elements.find((element) => element === activeElement)
  if (!current) {
    focusFirstControl(elements)
    return
  }

  const currentRect = current.getBoundingClientRect()
  const currentX = currentRect.left + currentRect.width / 2
  const currentY = currentRect.top + currentRect.height / 2
  const candidates = elements.flatMap((element) => {
    if (element === current) return []
    const rect = element.getBoundingClientRect()
    const horizontalCenter = rect.left + rect.width / 2
    const verticalCenter = rect.top + rect.height / 2
    const primaryDistance = direction === 'left'
      ? currentX - horizontalCenter
      : direction === 'right'
        ? horizontalCenter - currentX
        : direction === 'up' ? currentY - verticalCenter : verticalCenter - currentY
    if (primaryDistance <= 2) return []
    const crossGap = direction === 'left' || direction === 'right'
      ? Math.max(0, currentRect.top - rect.bottom, rect.top - currentRect.bottom)
      : Math.max(0, currentRect.left - rect.right, rect.left - currentRect.right)
    const crossDistance = direction === 'left' || direction === 'right'
      ? Math.abs(currentY - verticalCenter)
      : Math.abs(currentX - horizontalCenter)
    return [{ element, primaryDistance, crossGap, crossDistance }]
  })
  const aligned = candidates.filter((candidate) => candidate.crossGap <= 1)
  const pool = aligned.length > 0
    ? aligned.sort((left, right) =>
        left.primaryDistance - right.primaryDistance || left.crossDistance - right.crossDistance,
      )
    : candidates.sort((left, right) =>
        left.crossGap - right.crossGap || left.primaryDistance - right.primaryDistance,
      )
  focusWithGamepad(pool[0]?.element)
}

function activateFocusedControl(): void {
  const elements = getFocusableElements()
  const focused = elements.find((element) => element === document.activeElement)
    ?? focusFirstControl(elements)
  focused?.click()
}

function clearGamepadFocus(): void {
  document.querySelectorAll(`.${GAMEPAD_FOCUS_CLASS}`).forEach((element) =>
    element.classList.remove(GAMEPAD_FOCUS_CLASS),
  )
}

function readDirection(gamepad: Gamepad): Direction | null {
  const buttons = gamepad.buttons
  if (buttons[12]?.pressed) return 'up'
  if (buttons[13]?.pressed) return 'down'
  if (buttons[14]?.pressed) return 'left'
  if (buttons[15]?.pressed) return 'right'

  const horizontal = gamepad.axes[0] ?? 0
  const vertical = gamepad.axes[1] ?? 0
  if (Math.max(Math.abs(horizontal), Math.abs(vertical)) < AXIS_THRESHOLD) return null
  if (Math.abs(horizontal) > Math.abs(vertical)) return horizontal < 0 ? 'left' : 'right'
  return vertical < 0 ? 'up' : 'down'
}

export function useGamepadNavigation(): boolean {
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    let frameId: number | null = null
    let activeGamepadIndex: number | null = null
    let previousSelect = false
    let previousDirection: Direction | null = null
    let directionStartedAt = 0
    let lastDirectionMoveAt = 0

    const getConnectedGamepads = () =>
      [...(navigator.getGamepads?.() ?? [])].filter((gamepad): gamepad is Gamepad =>
        gamepad !== null && gamepad.connected,
      )

    const poll = () => {
      const gamepads = getConnectedGamepads()
      const gamepad = gamepads.find((candidate) => candidate.index === activeGamepadIndex)
        ?? gamepads[0]
      if (!gamepad) {
        activeGamepadIndex = null
        frameId = null
        setConnected(false)
        clearGamepadFocus()
        return
      }

      activeGamepadIndex = gamepad.index
      const now = performance.now()
      const direction = readDirection(gamepad)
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

      const selectPressed = gamepad.buttons[0]?.pressed ?? false
      if (selectPressed && !previousSelect) activateFocusedControl()
      previousSelect = selectPressed
      frameId = window.requestAnimationFrame(poll)
    }

    const startPolling = () => {
      if (frameId !== null || getConnectedGamepads().length === 0) return
      setConnected(true)
      frameId = window.requestAnimationFrame(poll)
    }

    const onConnected = () => startPolling()
    const onDisconnected = (event: GamepadEvent) => {
      if (event.gamepad.index !== activeGamepadIndex) return
      activeGamepadIndex = null
      previousSelect = false
      previousDirection = null
      if (frameId !== null) window.cancelAnimationFrame(frameId)
      frameId = null
      setConnected(false)
      clearGamepadFocus()
      startPolling()
    }

    window.addEventListener('gamepadconnected', onConnected)
    window.addEventListener('gamepaddisconnected', onDisconnected)
    window.addEventListener('keydown', clearGamepadFocus)
    window.addEventListener('pointerdown', clearGamepadFocus)
    startPolling()

    return () => {
      window.removeEventListener('gamepadconnected', onConnected)
      window.removeEventListener('gamepaddisconnected', onDisconnected)
      window.removeEventListener('keydown', clearGamepadFocus)
      window.removeEventListener('pointerdown', clearGamepadFocus)
      if (frameId !== null) window.cancelAnimationFrame(frameId)
    }
  }, [])

  return connected
}
