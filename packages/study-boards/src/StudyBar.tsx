import { getCommand } from '@lifeboard/node-kit'
import { useEditor, useValue } from '@lifeboard/canvas'
import { Play } from 'lucide-react'
import { BLANK_SLIDE } from './make'
import { drawSlides, hasSlides } from './slides'
import { hasTopics, setAllFolded } from './topics/map'
import './study.css'

/** On a board of slides: show them, or add one. On a mind map: fold and unfold all of it. */
export function StudyBar() {
	const editor = useEditor()
	const { slides, map, readonly } = useValue('lifeboard:study-bar', () => ({ slides: hasSlides(editor), map: hasTopics(editor), readonly: editor.getInstanceState().isReadonly }), [editor])
	if (!slides && !map) return null
	const stop = (e: React.SyntheticEvent) => e.stopPropagation()
	return (
		<div className="lb-study-bar" role="toolbar" aria-label={slides ? 'Slides' : 'Mind map'} onPointerDown={stop} onPointerUp={stop}>
			{slides && (
				<>
					<button type="button" className="lb-study-bar__main" onClick={() => getCommand('view.present')?.run({ editor, view: 'board' })}>
						<Play size={13} aria-hidden="true" /> Present
					</button>
					{!readonly && (
						<button
							type="button"
							onClick={() => {
								const [id] = drawSlides(editor, [BLANK_SLIDE]).ids
								editor.select(id!)
								editor.zoomToSelection({ duration: 200 })
							}}
						>
							Add a slide
						</button>
					)}
				</>
			)}
			{map && !readonly && (
				<>
					<button type="button" onClick={() => setAllFolded(editor, false)}>
						Unfold all
					</button>
					<button type="button" onClick={() => setAllFolded(editor, true)}>
						Fold all
					</button>
				</>
			)}
		</div>
	)
}
