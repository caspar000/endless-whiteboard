import { atom } from '@lifeboard/canvas'

/** Practice's sounds: short tones made in the browser, so there is nothing to download. Muted per device. */

const KEY = 'lifeboard:practice:muted'

function load(): boolean {
	try {
		return localStorage.getItem(KEY) === '1'
	} catch {
		return false
	}
}

const muted = atom('lifeboard:practice-muted', load())
export const isMuted = (): boolean => muted.get()
export function setMuted(next: boolean): void {
	muted.set(next)
	try {
		localStorage.setItem(KEY, next ? '1' : '0')
	} catch {
		// Forgotten on a reload, then.
	}
}

let context: AudioContext | null = null

/** A tone at `hz`, starting so many seconds from now. A browser lets a page make sound only in answer to a press, which each of these is. */
function tone(hz: number, { after = 0, long = 0.18, loud = 0.1, type = 'sine' as OscillatorType } = {}): void {
	if (muted.get() || typeof AudioContext === 'undefined') return
	context ??= new AudioContext()
	if (context.state === 'suspended') void context.resume()
	const start = context.currentTime + after
	const source = context.createOscillator()
	const volume = context.createGain()
	source.type = type
	source.frequency.value = hz
	volume.gain.setValueAtTime(0, start)
	volume.gain.linearRampToValueAtTime(loud, start + 0.01)
	volume.gain.exponentialRampToValueAtTime(0.0001, start + long)
	source.connect(volume).connect(context.destination)
	source.start(start)
	source.stop(start + long + 0.02)
}

/** `grade`: 0 for Missed to 3 for Effortless. Better sounds higher. */
export const playPress = (grade: number): void => tone(300 + grade * 60, { long: 0.12, loud: 0.06, type: 'triangle' })
export function playLand(grade: number): void {
	tone(520 + grade * 90, { long: 0.22 })
	tone(780 + grade * 135, { after: 0.05, long: 0.3, loud: 0.07 })
}
export const playNothing = (): void => tone(180, { long: 0.15, loud: 0.05 })
export const playRankUp = (): void => [523, 659, 784, 1047].forEach((hz, i) => tone(hz, { after: i * 0.09, long: 0.5 }))
