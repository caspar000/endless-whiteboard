import { createShapePropsMigrationSequence, type NodeDefinition } from '@lifeboard/node-kit'
import { T } from '@lifeboard/canvas'
import { Network } from 'lucide-react'
import { TopicComponent } from './TopicComponent'

export const TOPIC_TYPE = 'node.topic'

export interface TopicProps {
	text: string
	/** Where it is from, in words and as a link into the Library. */
	from: string
	link: string
	/** The skill it stands for, or ''. */
	nodeId: string
	/** 0 is the middle of its map. */
	level: number
	/** Which way it grows: 'left', 'right', or '' for the middle one. */
	side: string
	/** What grows from it is put away. */
	folded: boolean
	/** Claude added it and no source backs it. */
	made: boolean
}

/** One topic of a mind map. What it grows from is the arrow into it, so the map is an ordinary board. */
export const topicDefinition: NodeDefinition<TopicProps> = {
	type: TOPIC_TYPE,
	label: 'Topic',
	insertTitle: 'Add a mind map topic',
	icon: 'T',
	toolbarIcon: Network,
	props: { text: T.string, from: T.string, link: T.string, nodeId: T.string, level: T.number, side: T.string, folded: T.boolean, made: T.boolean },
	migrations: createShapePropsMigrationSequence({ sequence: [] }),
	defaultProps: () => ({ text: '', from: '', link: '', nodeId: '', level: 0, side: '', folded: false, made: false }),
	defaultSize: { w: 200, h: 150 },
	component: TopicComponent,
	canEdit: true,
	// Its fold button stands beside it, on the line.
	clip: false,
	getLabel: (shape) => shape.props.text || undefined,
}
