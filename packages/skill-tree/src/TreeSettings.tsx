import { Select } from '@lifeboard/node-kit'
import { useSyncExternalStore, type ReactNode } from 'react'
import { useValue } from '@lifeboard/canvas'
import { getTreePrefs, setTreePrefs, subscribeToTreePrefs } from './treePrefs'
import { DEFAULT_LAYOUT, getLayoutConfig, setLayoutConfig } from './tree/layoutConfig'
import { LayoutFields } from './tree/LayoutFields'
import { MasteryBuilder } from './MasteryBuilder'
import { TreeList } from './TreeList'

/** The extension's page in Settings: the trees (TreeList.tsx), the Mastery builder, then the skill-tree defaults (each tree can override them). */
export function TreeSettings() {
	const prefs = useSyncExternalStore(subscribeToTreePrefs, getTreePrefs)
	const layout = useValue('lifeboard:skill-tree-layout-settings', getLayoutConfig, [])
	return (
		<>
			<div className="lb-appearance__card">
				<h3 className="lb-mastery__title">Trees</h3>
				<TreeList />
			</div>
			<div className="lb-appearance__card">
				<h3 className="lb-mastery__title">Mastery</h3>
				<MasteryBuilder />
			</div>
			<div className="lb-appearance__card">
				<Row title="A tree shown on a board" hint="What it opens on: its skill nodes, or those and the items tagged to them. Shift+E switches between the two.">
					<Select value={prefs.importShows} onChange={(value) => setTreePrefs({ importShows: value === 'overview' ? 'overview' : 'all' })}>
						<option value="all">Everything</option>
						<option value="overview">Skill nodes only</option>
					</Select>
				</Row>
				<Row title="Show tree headers" hint="Draw each tree's header card, to select it and change where its view starts.">
					<input type="checkbox" checked={prefs.showHeaders} onChange={(e) => setTreePrefs({ showHeaders: e.target.checked })} />
				</Row>
				<Row
					title="How trees look"
					hint="Bubbles joined by lines, or a map of hexagons where each branch is a territory with its own colour and name. Nothing moves when you switch, and each device keeps its own choice."
				>
					<Select aria-label="How trees look" value={prefs.nodeShape} onChange={(value) => setTreePrefs({ nodeShape: value === 'hexagon' ? 'hexagon' : 'round' })}>
						<option value="round">Bubbles</option>
						<option value="hexagon">Hexagons</option>
					</Select>
				</Row>
				<Row
					title="Layout"
					hint="The whole-life board grows from You through a maze of hexagons, branch by branch, the maze only as big as the tree needs. Re-calculate a board's layout (⌘K) to see a change."
				>
					<span className="lb-tree-setting__value">Maze</span>
				</Row>
				<details className="lb-tree-advanced">
					<summary>Advanced</summary>
					<LayoutFields config={layout} onChange={setLayoutConfig} />
					<button type="button" className="lb-tree-advanced__reset" onClick={() => setLayoutConfig(DEFAULT_LAYOUT)}>
						Back to the defaults
					</button>
				</details>
			</div>
		</>
	)
}

function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
	return (
		<div className="lb-tree-setting">
			<span className="lb-tree-setting__label">
				<span className="lb-tree-setting__title">{title}</span>
				<span className="lb-tree-setting__hint">{hint}</span>
			</span>
			{children}
		</div>
	)
}
