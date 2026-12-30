import { agentAsker, titleCase } from '@lifeboard/node-kit'
import { getTreeDefs, treeGraph } from '@lifeboard/skill-tree'
import { useValue } from '@lifeboard/canvas'
import { Network, Presentation, Sparkles } from 'lucide-react'
import { startMap, startSlides } from './make'
import { openStudyBoard, studyBoards } from './store'
import './study.css'

/** A skill's slides and mind maps, in its window, and the ways to make them. */
export function SkillBoards({ nodeId }: { nodeId: string }) {
	const boards = useValue('lifeboard:study-boards', () => studyBoards.all().filter((b) => b.nodeId === nodeId).sort((a, b) => b.at - a.at), [nodeId])
	const name = useValue('lifeboard:study-skill', () => titleCase(treeGraph(getTreeDefs()).nodes.get(nodeId)?.def.name ?? ''), [nodeId])
	const ask = useValue('lifeboard:study-asker', agentAsker, [])
	if (!name) return null
	const make = (what: 'slides' | 'a mind map') => {
		if (ask) ask(`Make ${what} about the skill "${name}". Read the pages that teach it first, and link what you take from them.`)
		else void (what === 'slides' ? startSlides(name, nodeId) : startMap(name, nodeId))
	}
	return (
		<section>
			<h4>Slides and Mind Maps</h4>
			{boards.map((board) => {
				const Icon = board.kind === 'map' ? Network : Presentation
				return (
					<button key={board.id} type="button" className="lb-study-row" onClick={() => void openStudyBoard(board)}>
						<Icon size={16} aria-hidden="true" />
						<span>{board.name}</span>
						<small>{board.kind === 'map' ? 'Mind map' : 'Slides'}</small>
					</button>
				)
			})}
			<div className="lb-study-actions">
				<button type="button" className="lb-btn lb-btn--icon" onClick={() => make('slides')}>
					{ask && <Sparkles size={14} aria-hidden="true" />} {ask ? 'Ask the agent for slides' : 'Start slides'}
				</button>
				<button type="button" className="lb-btn lb-btn--icon" onClick={() => make('a mind map')}>
					{ask && <Sparkles size={14} aria-hidden="true" />} {ask ? 'Ask the agent for a mind map' : 'Start a mind map'}
				</button>
			</div>
		</section>
	)
}
