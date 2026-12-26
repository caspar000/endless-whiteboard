import { closeWindow, type WindowParams } from '@lifeboard/node-kit'
import { useState } from 'react'
import { dayOf } from './days'
import { Remove, SkillMark, SkillPicker } from './parts'
import { NOTE_WINDOW, openSkill } from './session'
import { fields, nodeName } from './skills'
import { newRecordId, practiceNotes } from './store'

/** An answer of Claude's to keep: on which skill, and as much of it as you want. */
export default function NoteWindow({ params }: { params: WindowParams }) {
	const [text, setText] = useState(params.text ?? '')
	const [nodeId, setNodeId] = useState(params.nodeId ?? '')
	if (!fields().length) return <p className="lb-prac lb-prac-skill lb-prac-empty">Notes are kept on the skills you practise. Choose a skill tree in Practice first.</p>
	return (
		<form
			className="lb-prac lb-prac-skill"
			onSubmit={(e) => {
				e.preventDefault()
				practiceNotes.put({ id: newRecordId(), nodeId, day: dayOf(), at: Date.now(), text: text.trim(), files: [] })
				closeWindow(NOTE_WINDOW)
				openSkill(nodeId)
			}}
		>
			<div className="lb-prac-form">
				<div>
					<span className="lb-prac-label">Skill</span>
					{nodeId ? (
						<ul className="lb-prac-form__items">
							<li>
								<SkillMark nodeId={nodeId} size={22} />
								<span>{nodeName(nodeId)}</span>
								<Remove label="Pick another skill" onClick={() => setNodeId('')} />
							</li>
						</ul>
					) : (
						<SkillPicker label="Find a skill" onPick={setNodeId} />
					)}
				</div>
				<label>
					Note
					<textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} />
				</label>
			</div>
			<div className="lb-prac-actions">
				<span className="lb-prac-grow" />
				<button type="submit" className="lb-btn lb-btn--primary" disabled={!nodeId || !text.trim()}>
					Save note
				</button>
			</div>
		</form>
	)
}
