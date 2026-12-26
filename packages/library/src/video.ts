/** Where a video plays, and from when to when. */
export interface Clip {
	/** A YouTube or Vimeo id. */
	id: string
	host: 'youtube' | 'vimeo'
	/** Seconds, 0 for the start or the end of it. */
	start: number
	end: number
}

/** Seconds from `90`, `1:30`, `1:02:30` or `1m30s`; 0 for nothing, null for what isn't a time. */
export function readTime(text: string): number | null {
	const said = text.trim().toLowerCase()
	if (!said) return 0
	if (/^\d+(:\d{1,2}){0,2}$/.test(said)) return said.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
	const parts = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(said)
	return parts ? Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0) : null
}

export function sayTime(seconds: number): string {
	const two = (n: number) => String(n).padStart(2, '0')
	const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60]
	return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

export function readVideo(address: string): Clip | null {
	let url: URL
	try {
		url = new URL(address)
	} catch {
		return null
	}
	const host = url.hostname.replace(/^(www|m|music)\./, '')
	const path = url.pathname.split('/').filter(Boolean)
	const time = (key: string) => readTime(url.searchParams.get(key) ?? '') ?? 0
	if (host === 'vimeo.com' && /^\d+$/.test(path[0] ?? '')) return { host: 'vimeo', id: path[0]!, start: readTime(/t=(\w+)/.exec(url.hash)?.[1] ?? '') ?? 0, end: 0 }
	const id =
		host === 'youtu.be'
			? path[0]
			: host === 'youtube.com' || host === 'youtube-nocookie.com'
				? path[0] === 'watch'
					? url.searchParams.get('v')
					: ['shorts', 'embed', 'live'].includes(path[0] ?? '')
						? path[1]
						: null
				: null
	return id && /^[\w-]{6,20}$/.test(id) ? { host: 'youtube', id, start: time('t') || time('start'), end: time('end') } : null
}

/** The player's address. YouTube's stops at `end` by itself; Vimeo's has no end to give. */
export function playerUrl({ host, id, start, end }: Clip): string {
	if (host === 'vimeo') return `https://player.vimeo.com/video/${id}?dnt=1${start ? `#t=${start}s` : ''}`
	const params = new URLSearchParams({ rel: '0' })
	if (start) params.set('start', String(start))
	if (end > start) params.set('end', String(end))
	return `https://www.youtube-nocookie.com/embed/${id}?${params}`
}

export const saySpan = (start: number, end: number): string => (end > start ? `${sayTime(start)}–${sayTime(end)}` : start ? `from ${sayTime(start)}` : '')
