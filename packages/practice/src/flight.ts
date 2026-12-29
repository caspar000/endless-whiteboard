/** XP flying from the button pressed to the bar, where it bursts. Plain animations, outside React: nothing here is state. */

export const isCalm = (): boolean => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Over once it has played, or after its time where a page draws no frames. */
const played = (animation: Animation, ms: number): Promise<unknown> => Promise.race([animation.finished.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, ms + 150))])

function piece(stage: HTMLElement, name: string, x: number, y: number): HTMLElement {
	const el = document.createElement('div')
	el.className = name
	el.style.left = `${x}px`
	el.style.top = `${y}px`
	el.setAttribute('aria-hidden', 'true')
	stage.append(el)
	return el
}

export function burst(stage: HTMLElement, x: number, y: number, bits: number, reach: number): void {
	const ring = piece(stage, 'lb-prac-ring', x, y)
	void played(ring.animate([{ transform: 'scale(.4)', opacity: 0.55 }, { transform: `scale(${reach / 14})`, opacity: 0 }], { duration: 460, easing: 'ease-out' }), 460).then(() => ring.remove())
	for (let i = 0; i < bits; i++) {
		const angle = Math.random() * Math.PI * 2
		const far = reach * (0.5 + Math.random())
		const long = 420 + Math.random() * 320
		const bit = piece(stage, 'lb-prac-bit', x, y)
		const to = `translate(${Math.cos(angle) * far}px, ${Math.sin(angle) * far}px) scale(.2)`
		void played(bit.animate([{ transform: 'translate(0, 0)', opacity: 1 }, { transform: to, opacity: 0 }], { duration: long, easing: 'cubic-bezier(.1,.7,.3,1)' }), long).then(() => bit.remove())
	}
}

/** Resolves as it lands on the filled end of the bar. */
export async function flyXp(stage: HTMLElement, from: HTMLElement, fill: HTMLElement, xp: number, grade: number): Promise<void> {
	const at = stage.getBoundingClientRect()
	const start = from.getBoundingClientRect()
	const end = fill.getBoundingClientRect()
	const [x0, y0] = [start.left - at.left + start.width / 2 + stage.scrollLeft, start.top - at.top + start.height / 2 + stage.scrollTop]
	const [x1, y1] = [end.right - at.left + stage.scrollLeft, end.top - at.top + end.height / 2 + stage.scrollTop]
	const orb = piece(stage, 'lb-prac-orb', x0, y0)
	orb.textContent = `+${xp}`
	await played(
		orb.animate(
			[
				{ left: `${x0}px`, top: `${y0}px`, transform: 'scale(.2)', offset: 0 },
				{ left: `${x0}px`, top: `${y0 - 34}px`, transform: 'scale(1.15)', offset: 0.35 },
				{ left: `${x1}px`, top: `${y1}px`, transform: 'scale(.55)', offset: 1 },
			],
			{ duration: 620, easing: 'cubic-bezier(.5,0,.6,1)' }
		),
		620
	)
	orb.remove()
	burst(stage, x1, y1, 10 + grade * 4, 60)
}
