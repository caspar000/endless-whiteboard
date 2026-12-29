import { clock } from './stills.js'
import type { Video } from './youtube.js'

/** Seconds of speech put on one line, so a time isn't repeated every few words. */
const LINE = 12

/** What a video says, a line for every few seconds with its time, under its chapters. From `from` on, when only the rest is wanted. */
export function transcript(video: Video, from = 0): string[] {
	const out: string[] = []
	const chapters = video.chapters.filter((_, i) => (video.chapters[i + 1]?.at ?? Infinity) > from)
	let open: { at: number; text: string } | null = null
	const close = () => {
		if (open) out.push(`${clock(open.at)} ${open.text}`)
		open = null
	}
	for (const line of video.lines) {
		if (line.at < from) continue
		while (chapters[0] && chapters[0].at <= line.at) {
			close()
			out.push(`## ${chapters.shift()!.title}`)
		}
		if (open && line.at - open.at >= LINE) close()
		if (open) open.text += ` ${line.text}`
		else open = { ...line }
	}
	close()
	// Without captions the chapters are all there is to go by.
	return [...out, ...chapters.map((c) => `## ${c.title}, from ${clock(c.at)}`)]
}

/** The start of what is written under it, without the links, the hashtags and the chapters given already. */
export function about(video: Video, most = 700): string {
	const lines = video.description
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line && !/https?:\/\/|www\./i.test(line) && !/^(#\S+\s*)+$/.test(line) && !(video.chapters.length && line.length < 90 && /\b\d{1,2}:\d{2}\b/.test(line)))
	const said = lines.join('\n')
	return said.length > most ? `${said.slice(0, most)}…` : said
}

/** `0:43`, `1:02:03` or `43.5` in seconds, or null. */
export function seconds(time: string): number | null {
	const said = time.trim()
	if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(said)) return null
	return said.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
}
