import type { ExerciseShow } from '@lifeboard/skill-tree'
import { ExternalLink, Play } from 'lucide-react'
import { useState } from 'react'
import { clock } from './days'

const youtubeId = (url: string): string => /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(url)?.[1] ?? ''

const clipOf = ({ from, to }: ExerciseShow): string => (to ? `${clock(from)} to ${clock(to)}` : from ? `From ${clock(from)}` : '')

/** What an exercise shows: a clip, a picture or a page. A clip loads its player once it is pressed, so nothing is asked of its site before. */
export function Show({ show }: { show: ExerciseShow }) {
	const [on, setOn] = useState(false)
	const video = youtubeId(show.url)
	const clip = clipOf(show)
	const name = show.title || (video ? 'Video' : show.page || 'Open the source')
	const where = [show.title && show.page, clip].filter(Boolean).join(', ')
	return (
		<figure className="lb-prac-show">
			{show.picture && <img src={show.picture} alt={show.title} loading="lazy" />}
			{video ? (
				on ? (
					<iframe
						title={name}
						src={`https://www.youtube-nocookie.com/embed/${video}?autoplay=1&rel=0&start=${Math.floor(show.from)}${show.to ? `&end=${Math.ceil(show.to)}` : ''}`}
						allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
						referrerPolicy="strict-origin-when-cross-origin"
					/>
				) : (
					<button type="button" onClick={() => setOn(true)}>
						<span className="lb-prac-show__play" aria-hidden="true">
							<Play size={20} />
						</span>
						<b>{name}</b>
						{where && <span className="lb-prac-dim">{where}</span>}
					</button>
				)
			) : (
				(show.url || show.page) && (
					<figcaption>
						{show.url ? (
							<a href={show.url} target="_blank" rel="noreferrer">
								{name} <ExternalLink size={13} aria-hidden="true" />
							</a>
						) : (
							<b>{name}</b>
						)}
						{where && <span className="lb-prac-dim">{where}</span>}
					</figcaption>
				)
			)}
			{video && on && (
				<figcaption>
					<button type="button" className="lb-prac-link" onClick={() => setOn(false)}>
						Back to the start of the clip
					</button>
				</figcaption>
			)}
		</figure>
	)
}
