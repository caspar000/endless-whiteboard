import type { OperationManifestEntry, OperationResult } from '@lifeboard/mcp-server/protocol'
import { isRecord } from '../agent.js'
import type { HostTool, Invoke } from '../hostBridge.js'
import { Resting, type VideoFetcher } from './fetcher.js'
import type { Mullvad } from './mullvad.js'
import { clock, MOST_STILLS, sheet } from './stills.js'
import { about, seconds, transcript } from './transcript.js'
import { urlOf, videoId, type Video } from './youtube.js'

/** Characters given at once. Claude puts a longer answer in a file it then can't open. */
const MOST = 40_000
/** How long a call waits for videos that aren't here yet. Codex gives up on a tool after a minute. */
const PATIENCE = 40_000
const MOST_AT_ONCE = 20
const MOST_CLIPS = 4
/** A clip with only a start. */
const CLIP = 2
/** Over a longer stretch the camera cuts, so there is no one place where things move. */
const LONGEST_CROP = 60

const words = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])

const entry = (id: string, title: string, description: string, properties: Record<string, unknown>, required: string[] = []): OperationManifestEntry => ({
	id,
	title,
	description,
	readOnly: true,
	inputSchema: { type: 'object', properties, required, additionalProperties: false },
})

/** The ids in these addresses, and what isn't a YouTube video. */
function idsIn(asked: readonly string[]): { ids: string[]; others: string[] } {
	const found = asked.map((url) => ({ url, id: videoId(url) }))
	return { ids: [...new Set(found.flatMap(({ id }) => id ?? []))], others: found.flatMap(({ url, id }) => (id ? [] : [url])) }
}

/** Every video of a syllabus, a page of them at a time. */
async function videosOf(page: Invoke, syllabus: string): Promise<string[] | string> {
	const urls: string[] = []
	let from: number | undefined
	do {
		const read = await page('skill.syllabus.read', { syllabus, videos: true, ...(from ? { from } : {}) })
		if (!read.ok) return read.error
		const { videos, next }: Record<string, unknown> = isRecord(read.data) ? read.data : {}
		if (!Array.isArray(videos)) return 'This version of Lifeboard cannot list the videos of a syllabus. Ask the user to reload it.'
		urls.push(...videos.flatMap((v) => (isRecord(v) && typeof v.url === 'string' ? [v.url] : [])))
		from = typeof next === 'number' ? next : undefined
	} while (from)
	return urls
}

const at = (time: number): string => new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** Where the fetching stands, in words the agent can pass on. */
function standing(fetcher: VideoFetcher, of?: readonly string[]): Record<string, unknown> {
	const { ready, waiting, failed, minutesLeft, held } = fetcher.status(of)
	const { routes, restingUntil } = fetcher
	const { directLimited, vpnReady, vpnTurnedOff } = routes
	const notes = [
		held,
		restingUntil ? `YouTube is limiting this Mac${vpnReady ? ' and the VPN' : ''}. Fetching goes on by itself, next try at ${at(restingUntil)}. What is ready can be read meanwhile.` : '',
		directLimited && !restingUntil && vpnReady ? 'YouTube is limiting this Mac’s own address, so it goes through the user’s Mullvad VPN.' : '',
		directLimited && vpnTurnedOff ? 'The user turned the VPN off. Don’t ask about it again. If they want it back, call video.vpn.' : '',
		directLimited && !vpnReady && !vpnTurnedOff ? 'With the user’s Mullvad VPN it can go on now. Ask them whether to use it, and on a yes call video.vpn. That is needed once.' : '',
	].filter(Boolean)
	return {
		...(of ? { ready } : {}),
		fetching: waiting,
		...(waiting && !restingUntil && !held ? { minutesLeft } : {}),
		...(Object.keys(failed).length ? { cannotBeHad: Object.entries(failed).map(([id, why]) => ({ video: urlOf(id), why })) } : {}),
		...(notes.length ? { note: notes.join(' ') } : {}),
	}
}

/** One video as text, as much of it as fits in `room`, and where the rest begins. */
export function told(video: Video, from: number, room: number): { data: Record<string, unknown>; size: number; next?: string } {
	const head = {
		video: urlOf(video.id),
		title: video.title,
		channel: video.channel,
		length: clock(video.seconds),
		...(from ? { from: clock(from) } : { about: about(video) }),
		...(video.captions === 'none' ? { note: 'It has no captions. Look at it with video.look.' } : { captions: video.captions, language: video.language }),
	}
	const lines = transcript(video, from)
	let size = JSON.stringify(head).length
	let count = 0
	while (count < lines.length && size + lines[count]!.length < room) size += lines[count++]!.length + 2
	const rest = lines.slice(count).find((line) => !line.startsWith('##'))
	return { data: { ...head, text: lines.slice(0, count).join('\n') }, size, ...(rest ? { next: rest.split(' ')[0]! } : {}) }
}

async function read(fetcher: VideoFetcher, args: Record<string, unknown>): Promise<OperationResult> {
	const { ids, others } = idsIn(words(args.videos))
	if (!ids.length) return { ok: false, error: 'Give the addresses of YouTube videos.' }
	if (ids.length > MOST_AT_ONCE) return { ok: false, error: `At most ${MOST_AT_ONCE} videos at once. Get the others ready with video.fetch.` }
	const start = args.from === undefined ? 0 : seconds(String(args.from))
	if (start === null) return { ok: false, error: `"${String(args.from)}" is not a time. Write it like 12:30.` }
	const videos = await fetcher.have(ids, PATIENCE)
	const given: Record<string, unknown>[] = []
	let room = MOST
	let next: Record<string, unknown> | null = null
	for (const [i, video] of videos.entries()) {
		const from = i === 0 ? start : 0
		const part = told(video, from, room)
		// One that is cut anyway is better begun on a page of its own.
		if (part.next && given.length) {
			next = { videos: videos.slice(i).map((v) => urlOf(v.id)) }
			break
		}
		given.push(part.data)
		room -= part.size
		if (part.next) {
			next = { videos: videos.slice(i).map((v) => urlOf(v.id)), from: part.next }
			break
		}
	}
	const missing = ids.filter((id) => !videos.some((v) => v.id === id))
	return {
		ok: true,
		data: {
			videos: given,
			...(next ? { more: 'Call again with these for the rest.', next } : {}),
			...(missing.length ? { notHereYet: missing.map((id) => urlOf(id)), ...standing(fetcher, missing) } : {}),
			...(others.length ? { notYouTube: others } : {}),
		},
	}
}

async function look(fetcher: VideoFetcher, args: Record<string, unknown>): Promise<OperationResult> {
	const id = videoId(String(args.video ?? ''))
	if (!id) return { ok: false, error: 'Give the address of a YouTube video.' }
	const asked = words(args.clips)
	if (asked.length > MOST_CLIPS) return { ok: false, error: `At most ${MOST_CLIPS} clips at once.` }
	const clips: { from: number; to: number }[] = []
	for (const clip of asked) {
		const [start, end] = clip.split(/\s*[-–]\s*/)
		const from = seconds(start ?? '')
		const to = end === undefined ? (from ?? 0) + CLIP : seconds(end)
		if (from === null || to === null || to <= from) return { ok: false, error: `"${clip}" is not a clip. Write it like 0:43-0:46.` }
		clips.push({ from, to })
	}
	let file: string
	try {
		if (!clips.length) {
			// The whole of it, so its length has to be known.
			const [video] = await fetcher.have([id], PATIENCE)
			if (!video?.seconds) return { ok: true, data: { notHereYet: urlOf(id), ...standing(fetcher, [id]) } }
			clips.push({ from: 0, to: video.seconds })
		}
		file = await fetcher.pictureOf(id)
	} catch (error) {
		if (!(error instanceof Resting)) throw error
		fetcher.restingUntil ||= error.until
		return { ok: false, error: `The picture can't be fetched now. ${String(standing(fetcher, [id]).note ?? '')}` }
	}
	const stills = typeof args.stills === 'number' ? args.stills : 20
	const sheets = []
	for (const { from, to } of clips) sheets.push(await sheet(file, from, to, stills, args.whole === true || to - from > LONGEST_CROP))
	return {
		ok: true,
		data: {
			video: urlOf(id),
			sheets: sheets.map(({ times, cropped }, i) => ({
				clip: `${clock(clips[i]!.from, true)}-${clock(clips[i]!.to, true)}`,
				stills: times.length,
				apart: `${((clips[i]!.to - clips[i]!.from) / times.length).toFixed(2)} s`,
				...(cropped ? { cropped: 'to where it moves' } : {}),
			})),
			read: 'One picture for each clip. The stills go left to right, then down, and each has its time in the corner.',
		},
		images: sheets.map(({ jpeg }) => ({ mediaType: 'image/jpeg', data: jpeg.toString('base64') })),
	}
}

export function videoTools(fetcher: VideoFetcher, vpn: Pick<Mullvad, 'setUp' | 'forget'>, page: Invoke): HostTool[] {
	return [
		{
			entry: entry(
				'video.fetch',
				'Fetch YouTube videos',
				'Gets YouTube videos ready to read, in the background: what is said with the times, the chapters and the description. Each is kept on this Mac, so it is asked of YouTube once. Give a syllabus for all its videos, or videos. Returns at once with how many are ready and how long the rest takes, about four a minute. For a few videos skip this and call video.read, which waits for them. Do not call it again to wait: read what is ready meanwhile. With nothing it says how it stands.',
				{
					syllabus: { type: 'string', description: 'A syllabus by name or id, or a goal id such as "balisong".' },
					videos: { type: 'array', items: { type: 'string' }, description: 'Addresses of YouTube videos.' },
				}
			),
			run: async (args) => {
				const asked = words(args.videos)
				if (typeof args.syllabus === 'string' && args.syllabus.trim()) {
					const found = await videosOf(page, args.syllabus)
					if (typeof found === 'string') return { ok: false, error: found }
					asked.push(...found)
				}
				if (!asked.length) return { ok: true, data: args.syllabus ? { videos: 0 } : standing(fetcher) }
				const { ids, others } = idsIn(asked)
				fetcher.want(ids)
				return { ok: true, data: { videos: ids.length, ...standing(fetcher, ids), ...(others.length ? { notYouTube: others } : {}) } }
			},
		},
		{
			entry: entry(
				'video.read',
				'Read YouTube videos',
				'What is said in YouTube videos, as text with a time on every line, under their chapters, with the start of the description. Give about eight at once: a five-minute video is some 1,300 tokens. One that was not fetched yet is fetched now. Long answers come in parts, with what to ask for next. YouTube writes most captions by itself, so names of moves can be misheard. Write down what you learned with skill.video.note before you go on to the next ones.',
				{
					videos: { type: 'array', items: { type: 'string' }, description: 'Addresses of YouTube videos.' },
					from: { type: 'string', description: 'Start the first one at this time, such as 12:30.' },
				},
				['videos']
			),
			run: (args) => read(fetcher, args),
		},
		{
			entry: entry(
				'video.look',
				'Look at a YouTube video',
				`Shows stills of a YouTube video, one sheet for each clip, every still with its time, cropped to where it moves. For a fast move take the two or three seconds it lasts, found with video.read: 20 stills over 2 seconds show it finger by finger. Without clips it shows the whole video at a glance. A sheet costs about as much as reading a video, so look only at what the words leave open. Up to ${MOST_CLIPS} clips at once.`,
				{
					video: { type: 'string', description: 'The address of a YouTube video.' },
					clips: { type: 'array', items: { type: 'string' }, description: 'From and to, such as "0:43-0:45.5". Only a start gives two seconds.' },
					stills: { type: 'number', description: `Stills on each sheet, 4 to ${MOST_STILLS}. Defaults to 20.` },
					whole: { type: 'boolean', description: 'True for the whole picture, when the crop leaves out something you need.' },
				},
				['video']
			),
			run: (args) => look(fetcher, args),
		},
		{
			entry: {
				...entry(
					'video.vpn',
					'Fetch videos through Mullvad',
					'Lets the video tools go through the user’s Mullvad VPN whenever YouTube limits this Mac. Ask the user first, and call it only after they say yes. Once is enough: from then on it switches by itself, to the VPN, between servers and back. Only the videos go through it, and the rest of the Mac keeps its connection. It adds a device of its own to the Mullvad account the app here is logged in to, and installs sing-box with Homebrew if it is missing, which can take a few minutes. With use false it stops and takes that device off again.',
					{ use: { type: 'boolean', description: 'True to start using it, false to stop.' } },
					['use']
				),
				readOnly: false,
			},
			run: async (args) => {
				if (args.use !== true) {
					await vpn.forget()
					return { ok: true, data: { using: false } }
				}
				const device = await vpn.setUp()
				fetcher.goOn()
				return { ok: true, data: { using: true, device, note: 'It is used by itself while YouTube limits this Mac.' } }
			},
		},
	]
}
