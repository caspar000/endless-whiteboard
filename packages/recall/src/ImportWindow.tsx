import { useValue } from '@lifeboard/canvas'
import { chooseCardFile, dropCardFile, getCardFile, keepCardFile } from './importCards'
import '@lifeboard/practice/practice.css'
import './recall.css'

const SHOWN = 8
const cards = (n: number): string => `${n.toLocaleString('en')} ${n === 1 ? 'card' : 'cards'}`

/** What a file of cards would add, before any of it is kept. */
export default function ImportWindow() {
	const file = useValue('lifeboard:recall-import-file', getCardFile, [])
	const another = (
		<button type="button" className="lb-btn lb-btn--ghost" onClick={() => void chooseCardFile()}>
			Choose {file ? 'another' : 'a'} file
		</button>
	)
	if (!file || typeof file === 'string')
		return (
			<div className="lb-prac lb-prac-skill">
				{file ? (
					<p className="lb-prac-problem" role="alert">
						{file}
					</p>
				) : (
					<p className="lb-prac-dim">A file of cards for the skills of a tree, as JSON.</p>
				)}
				<div className="lb-prac-actions">{another}</div>
			</div>
		)
	const fresh = file.cards.length - file.changed
	return (
		<div className="lb-prac lb-prac-skill">
			<section>
				<strong>{file.name}</strong>
				{fresh > 0 && (
					<p>
						{cards(fresh)} to add, for {file.skills.toLocaleString('en')} {file.skills === 1 ? 'skill' : 'skills'}.
					</p>
				)}
				{file.changed > 0 && <p>{cards(file.changed)} you have will change to match the file. Their grades stay.</p>}
				{file.same > 0 && <p className="lb-prac-dim">{cards(file.same)} {file.same === 1 ? 'is' : 'are'} here already, as the file has {file.same === 1 ? 'it' : 'them'}.</p>}
				{!file.cards.length && !file.same && <p className="lb-prac-dim">Nothing in it can be kept.</p>}
			</section>
			{file.problems.length > 0 && (
				<section>
					<span className="lb-prac-label">Left out: {cards(file.problems.length)}</span>
					<ul className="lb-recall-left">
						{file.problems.slice(0, SHOWN).map((problem) => (
							<li key={problem}>{problem}</li>
						))}
						{file.problems.length > SHOWN && <li>And {(file.problems.length - SHOWN).toLocaleString('en')} more.</li>}
					</ul>
				</section>
			)}
			<div className="lb-prac-actions">
				{file.cards.length > 0 && (
					<button type="button" className="lb-btn lb-btn--primary" onClick={keepCardFile}>
						Keep {cards(file.cards.length)}
					</button>
				)}
				{another}
				<button type="button" className="lb-btn lb-btn--ghost" onClick={dropCardFile}>
					Cancel
				</button>
			</div>
		</div>
	)
}
