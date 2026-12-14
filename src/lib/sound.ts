let audio: AudioContext | undefined

/** Phones only allow sound after a tap, so this runs when a timer is started. */
export function unlockSound() {
  try {
    audio ??= new AudioContext()
    void audio.resume()
  } catch { /* no sound on this device: the timer still shows and vibrates */ }
}

export function beep(kind: 'tick' | 'change' | 'alarm') {
  navigator.vibrate?.(kind === 'tick' ? 60 : kind === 'change' ? 300 : [400, 200, 400, 200, 400])
  if (!audio || audio.state !== 'running') return
  const [pitch, length, times] = kind === 'tick' ? [660, 0.1, 1] : kind === 'change' ? [990, 0.45, 1] : [880, 0.35, 4]
  for (let i = 0; i < times; i++) {
    const at = audio.currentTime + i * 0.55
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.frequency.value = pitch
    volume.gain.setValueAtTime(0.5, at)
    volume.gain.exponentialRampToValueAtTime(0.001, at + length)
    tone.connect(volume).connect(audio.destination)
    tone.start(at)
    tone.stop(at + length)
  }
}
