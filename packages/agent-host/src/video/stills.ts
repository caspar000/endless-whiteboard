import { command, FFMPEG, run } from './run.js'

/** Stills of a stretch of a video on one sheet, each with its time, cropped to where something moves. */
export interface Sheet {
	jpeg: Buffer
	/** The time of each still, row by row. */
	times: number[]
	/** Whether part of the picture was left out, because nothing moved there. */
	cropped: boolean
}

export interface Box {
	x: number
	y: number
	w: number
	h: number
}

const COLUMNS = 4
/** What a model is shown is no wider than this. */
const SHEET_WIDTH = 1568
const CELL = SHEET_WIDTH / COLUMNS
export const MOST_STILLS = 24

/** The small grey picture motion is measured on. */
const GRID = { w: 64, h: 36, fps: 8 }

async function ffmpeg(args: readonly string[], input?: Buffer): Promise<Buffer> {
	const ran = await run(command(FFMPEG), ['-v', 'error', ...args], { ...(input ? { input } : {}), timeout: 60_000 })
	// It says so in some cases, and in others it stops as if all were well.
	if (!ran.out.length && (ran.code === 0 || /Nothing was written|received no packets/.test(ran.said))) throw new Error('The video has nothing at that time.')
	if (ran.code !== 0) throw new Error(`ffmpeg: ${ran.said.trim().split('\n').pop() ?? 'it stopped'}`)
	return ran.out
}

/**
 * Where the picture changes, as parts of its width and height, with room around it. The whole of it when
 * most of it does, as when the camera cuts, or when nothing does.
 */
export function movingBox(frames: Uint8Array, w = GRID.w, h = GRID.h): Box | null {
	const size = w * h
	const count = Math.floor(frames.length / size)
	if (count < 3) return null
	const change = new Float64Array(size)
	for (let f = 1; f < count; f++) for (let i = 0; i < size; i++) change[i]! += Math.abs(frames[f * size + i]! - frames[(f - 1) * size + i]!) / (count - 1)
	const most = Math.max(...change)
	if (most < 3) return null
	const floor = Math.max(2, most * 0.25)
	let [left, right, top, bottom] = [w, -1, h, -1]
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			if (change[y * w + x]! < floor) continue
			left = Math.min(left, x)
			right = Math.max(right, x)
			top = Math.min(top, y)
			bottom = Math.max(bottom, y)
		}
	}
	// Room around it, and never so close that a hand can't be told from the next.
	const width = Math.min(1, Math.max(0.35, (right - left + 1) / w + 0.12))
	const height = Math.min(1, Math.max(0.35, (bottom - top + 1) / h + 0.12))
	if (width * height > 0.75) return null
	const place = (from: number, to: number, cells: number, part: number) => Math.min(1 - part, Math.max(0, (from + to + 1) / 2 / cells - part / 2))
	return { x: place(left, right, w, width), y: place(top, bottom, h, height), w: width, h: height }
}

/** Digits, a point and a colon, five by seven, a row in each number. */
const GLYPHS: Readonly<Record<string, readonly number[]>> = {
	'0': [14, 17, 19, 21, 25, 17, 14],
	'1': [4, 12, 4, 4, 4, 4, 14],
	'2': [14, 17, 1, 2, 4, 8, 31],
	'3': [31, 2, 4, 2, 1, 17, 14],
	'4': [2, 6, 10, 18, 31, 2, 2],
	'5': [31, 16, 30, 1, 1, 17, 14],
	'6': [6, 8, 16, 30, 17, 17, 14],
	'7': [31, 1, 2, 4, 8, 8, 8],
	'8': [14, 17, 17, 14, 17, 17, 14],
	'9': [14, 17, 17, 15, 1, 2, 12],
	'.': [0, 0, 0, 0, 0, 12, 12],
	':': [0, 12, 12, 0, 12, 12, 0],
}
const SCALE = 3

/** `1:05.2`. */
export const clock = (seconds: number, tenths = false): string => {
	const said = tenths ? Math.round(seconds * 10) / 10 : Math.floor(seconds)
	const minutes = Math.floor(said / 60)
	const rest = said - minutes * 60
	const whole = tenths ? rest.toFixed(1) : String(rest)
	return `${minutes}:${whole.padStart(tenths ? 4 : 2, '0')}`
}

/** The times, drawn on a see-through picture the size of the sheet. Not every ffmpeg can write words. */
export function labels(times: readonly number[], width: number, height: number, cellHeight: number): Buffer {
	const rgba = Buffer.alloc(width * height * 4)
	const dot = (x: number, y: number, on: boolean) => {
		if (x >= width || y >= height) return
		const at = (y * width + x) * 4
		rgba.fill(on ? 255 : 0, at, at + 3)
		rgba[at + 3] = on ? 255 : 190
	}
	times.forEach((time, nth) => {
		const said = clock(time, true)
		const [left, top] = [(nth % COLUMNS) * CELL, Math.floor(nth / COLUMNS) * cellHeight]
		for (let y = 0; y < 9 * SCALE; y++) {
			for (let x = 0; x < (said.length * 6 + 1) * SCALE; x++) {
				const [column, row] = [Math.floor(x / SCALE) - 1, Math.floor(y / SCALE) - 1]
				const bits = GLYPHS[said[Math.floor(column / 6)] ?? '']?.[row] ?? 0
				dot(left + x, top + y, column >= 0 && column % 6 < 5 && ((bits >> (4 - (column % 6))) & 1) === 1)
			}
		}
	})
	return rgba
}

async function sizeOf(file: string): Promise<{ w: number; h: number }> {
	// ffprobe may not be beside it, and ffmpeg says the size of a picture it writes.
	const frame = await ffmpeg(['-i', file, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'ppm', 'pipe:1'])
	const [, w, h] = /^P6\s+(\d+)\s+(\d+)/.exec(frame.subarray(0, 40).toString('latin1')) ?? []
	if (!w || !h) throw new Error('That video has no picture.')
	return { w: Number(w), h: Number(h) }
}

const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2)

export async function sheet(file: string, from: number, to: number, count: number, whole = false): Promise<Sheet> {
	const stills = Math.min(MOST_STILLS, Math.max(4, Math.round(count)))
	const length = to - from
	const cut = ['-ss', String(from), '-t', String(length), '-i', file]
	const size = await sizeOf(file)
	const box = whole ? null : movingBox(await ffmpeg([...cut, '-vf', `fps=${GRID.fps},scale=${GRID.w}:${GRID.h},format=gray`, '-f', 'rawvideo', 'pipe:1']))
	const area = box ? { w: even(box.w * size.w), h: even(box.h * size.h), x: Math.floor(box.x * size.w), y: Math.floor(box.y * size.h) } : { ...size, x: 0, y: 0 }
	// An upright video would make a sheet too tall to see.
	const cell = { w: CELL, h: Math.min(even((CELL * area.h) / area.w), 400) }
	const rows = Math.ceil(stills / COLUMNS)
	const times = Array.from({ length: stills }, (_, i) => from + (i * length) / stills)
	const height = cell.h * rows
	const fit = `scale=${cell.w}:${cell.h}:force_original_aspect_ratio=decrease,pad=${cell.w}:${cell.h}:(ow-iw)/2:(oh-ih)/2`
	const jpeg = await ffmpeg(
		[
			...cut,
			...['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${SHEET_WIDTH}x${height}`, '-i', 'pipe:0'],
			...['-filter_complex', `[0:v]crop=${area.w}:${area.h}:${area.x}:${area.y},fps=${stills / length}:round=up:start_time=0,${fit},setsar=1,tile=${COLUMNS}x${rows}[sheet];[sheet][1:v]overlay=0:0`],
			...['-frames:v', '1', '-q:v', '4', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'],
		],
		labels(times, SHEET_WIDTH, height, cell.h)
	)
	return { jpeg, times, cropped: box !== null }
}
