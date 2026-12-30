let ctx: AudioContext | undefined
export const prefs = {
  volume: 0.6,
  music: true,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  mute: false,
  haptics: true,
  ...JSON.parse(localStorage.getItem('pr-prefs') || '{}'),
}
const music = new Audio('./groove.mp3')
music.preload = 'none'
music.loop = true
export function apply() {
  localStorage.setItem('pr-prefs', JSON.stringify(prefs))
  document.documentElement.classList.toggle('still', prefs.reduced)
  music.volume = prefs.volume * 0.34
  if (prefs.mute || !prefs.music || !prefs.volume || document.hidden)
    music.pause()
  else if (ctx && music.paused) void music.play().catch(() => {})
  if (prefs.mute) window.speechSynthesis?.cancel()
}
apply()
document.addEventListener('visibilitychange', apply)
document.addEventListener(
  'pointerdown',
  () => {
    if (!window.AudioContext) return
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    apply()
  },
  { passive: true },
)
export function sfx(kind = 'tap') {
  if (kind === 'hit' || kind === 'win')
    if (prefs.haptics) navigator.vibrate?.(kind === 'hit' ? 60 : [40, 50, 80])
  if (!ctx || prefs.mute || !prefs.volume || document.hidden) return
  const c = ctx
  const freqs: Record<string, number[]> = {
    tap: [550],
    ok: [550, 830],
    hit: [160, 84],
    crit: [140, 90, 790],
    tick: [940],
    win: [520, 660, 780, 1040],
    lose: [390, 310, 196],
    start: [300, 450],
  }
  ;(freqs[kind] || freqs.tap).forEach((hz, i) => {
    const osc = c.createOscillator(),
      gain = c.createGain(),
      t = c.currentTime + i * 0.09
    osc.type = kind === 'hit' || kind === 'crit' ? 'sawtooth' : 'sine'
    osc.frequency.setValueAtTime(hz, t)
    osc.frequency.exponentialRampToValueAtTime(
      hz * (hz < 200 ? 0.34 : 1.04),
      t + 0.12,
    )
    gain.gain.setValueAtTime(0.105 * prefs.volume, t)
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      t + (kind === 'tap' ? 0.065 : 0.28),
    )
    osc.connect(gain)
    gain.connect(c.destination)
    osc.start(t)
    osc.stop(t + 0.32)
  })
}
document.addEventListener('click', (e) => {
  if ((e.target as Element).closest('button')) sfx()
})
export function polish() {
  return window.speechSynthesis
    ?.getVoices()
    .find((v) => /^pl([-_]|$)/i.test(v.lang))
}
export function say(text: string, failed: () => void) {
  const voice = polish()
  if (!voice || prefs.mute || !prefs.volume) return failed()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'pl-PL'
  u.voice = voice
  u.rate = 0.86
  u.volume = prefs.volume
  u.onerror = failed
  speechSynthesis.cancel()
  speechSynthesis.speak(u)
}
