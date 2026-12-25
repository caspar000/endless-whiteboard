import { useValue } from '@lifeboard/canvas'
import { closeWindow, type WindowParams } from '@lifeboard/node-kit'
import { nodeName, practisedSkills, Remove, SkillMark, SkillPicker } from '@lifeboard/practice'
import { useMemo, useState } from 'react'
import { CardForm } from './CardForm'
import { fromAnswer } from './fromAnswer'
import { NEW_WINDOW } from './open'
import '@lifeboard/practice/practice.css'
import './recall.css'

/** A new card, blank or from an answer of Claude's. */
export default function NewCardWindow({ params }: { params: WindowParams }) {
	const [nodeId, setNodeId] = useState(params.nodeId ?? '')
	const start = useMemo(() => (params.text ? fromAnswer(params.text) : undefined), [params.text])
	const none = useValue('lifeboard:recall-no-skills', () => !practisedSkills().size, [])
	if (none) return <p className="lb-prac lb-prac-skill lb-prac-empty">A flashcard belongs to a skill you practise. Choose a skill tree in Practice first.</p>
	return (
		<div className="lb-prac lb-prac-skill">
			<div>
				<span className="lb-prac-label">Skill</span>
				{nodeId ? (
					<div className="lb-recall-picked">
						<SkillMark nodeId={nodeId} size={22} />
						<span>{nodeName(nodeId)}</span>
						<Remove label="Pick another skill" onClick={() => setNodeId('')} />
					</div>
				) : (
					<SkillPicker label="Find a skill" onPick={setNodeId} />
				)}
			</div>
			{nodeId && <CardForm key={nodeId} nodeId={nodeId} {...(start ? { start } : {})} onDone={() => closeWindow(NEW_WINDOW)} />}
		</div>
	)
}
