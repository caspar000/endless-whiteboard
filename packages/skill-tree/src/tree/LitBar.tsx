import { useEditor, useValue } from '@lifeboard/canvas'
import { X } from 'lucide-react'
import { isSkill } from '../board'
import { getLit, putOut } from '../lit'

/** Over a board with some of its skills picked out (lit.ts): which, and the way back to all of them. */
export function LitBar() {
	const editor = useEditor()
	const lit = useValue('lifeboard:lit-bar', () => (getLit() && editor.getCurrentPageShapes().some(isSkill) ? getLit() : null), [editor])
	if (!lit) return null
	return (
		<div className="lb-lit" role="status" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
			<span>
				Skills in <strong>{lit.label}</strong>
			</span>
			<button type="button" className="lb-icon-btn" aria-label="Show every skill" title="Show every skill" onClick={putOut}>
				<X size={14} aria-hidden />
			</button>
		</div>
	)
}
