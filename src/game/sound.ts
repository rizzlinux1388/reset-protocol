// Zero-dependency procedural Web Audio API sound effects for R.E.S.E.T. Protocol.
// Safe in SSR, headless tests, and autoplay-restricted browsers.

const MUTE_KEY = 'reset-protocol-muted'

let audioCtx: AudioContext | null = null
let cachedMuted: boolean | null = null

function canUseAudio(): boolean {
  return typeof window !== 'undefined' && ('AudioContext' in window || 'webkitAudioContext' in window)
}

function getContext(): AudioContext | null {
  if (!canUseAudio()) return null
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    try {
      audioCtx = new Ctor()
    } catch {
      return null
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {
      // Autoplay blocked until next gesture; safe to ignore.
    })
  }
  return audioCtx
}

export function isSoundMuted(): boolean {
  if (cachedMuted !== null) return cachedMuted
  try {
    cachedMuted = typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    cachedMuted = false
  }
  return cachedMuted
}

export function setSoundMuted(muted: boolean): void {
  cachedMuted = muted
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
    }
  } catch {
    // Ignore storage errors inside sandboxed iframes.
  }
}

export function toggleSoundMuted(): boolean {
  const next = !isSoundMuted()
  setSoundMuted(next)
  if (!next) playBrassClick()
  return next
}

function playTone(
  freqStart: number,
  freqEnd: number,
  duration: number,
  type: OscillatorType,
  gainPeak: number,
  delay = 0,
): void {
  if (isSoundMuted()) return
  const ctx = getContext()
  if (!ctx) return
  try {
    const now = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freqStart, now)
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration)
    }
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  } catch {
    // Silently ignore Web Audio errors on restricted devices.
  }
}

function playNoise(duration: number, filterFreq: number, gainPeak: number, delay = 0): void {
  if (isSoundMuted()) return
  const ctx = getContext()
  if (!ctx) return
  try {
    const now = ctx.currentTime + delay
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration))
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = Math.random() * 2 - 1
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer

    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(filterFreq, now)
    filter.Q.setValueAtTime(1.4, now)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(gainPeak, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)

    source.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    source.start(now)
    source.stop(now + duration + 0.02)
  } catch {
    // Ignore restricted Web Audio errors.
  }
}

export function playBrassClick(): void {
  playTone(760, 420, 0.055, 'triangle', 0.07)
  playNoise(0.03, 2400, 0.03)
}

export function playCardSnap(): void {
  playNoise(0.065, 1600, 0.085)
  playTone(210, 95, 0.06, 'sine', 0.06)
}

export function playCardDeal(): void {
  playNoise(0.09, 2100, 0.045)
  playTone(320, 520, 0.06, 'triangle', 0.025, 0.015)
}

export function playTrickWin(): void {
  playTone(392, 392, 0.14, 'triangle', 0.065, 0)
  playTone(493.88, 493.88, 0.16, 'triangle', 0.065, 0.06)
  playTone(587.33, 587.33, 0.24, 'triangle', 0.075, 0.12)
}

export function playTrickCancel(): void {
  playTone(170, 82, 0.22, 'sawtooth', 0.045)
  playNoise(0.12, 600, 0.045)
}

export function playVirusExpose(): void {
  // Electric Tesla coil crackle + rising warning hum
  playNoise(0.22, 3200, 0.09)
  playTone(160, 680, 0.16, 'sawtooth', 0.045)
  playTone(880, 320, 0.14, 'square', 0.025, 0.08)
}

export function playVirusMove(): void {
  // Bubbling glass jar pop
  playTone(300, 560, 0.09, 'sine', 0.06)
  playTone(420, 740, 0.08, 'sine', 0.045, 0.055)
}

export function playVirusTransfer(): void {
  playNoise(0.16, 2600, 0.06)
  playTone(520, 260, 0.16, 'triangle', 0.055)
  playTone(340, 680, 0.14, 'sine', 0.04, 0.09)
}

export function playVirusReset(): void {
  playTone(420, 140, 0.22, 'triangle', 0.06)
  playNoise(0.1, 1100, 0.04, 0.04)
}

export function playDestroyCard(): void {
  playNoise(0.16, 2900, 0.1)
  playTone(520, 120, 0.14, 'sawtooth', 0.05)
}

export function playRoundComplete(): void {
  const notes = [392, 493.88, 587.33, 783.99]
  notes.forEach((n, idx) => {
    playTone(n, n, 0.22, 'triangle', 0.065, idx * 0.085)
  })
}
