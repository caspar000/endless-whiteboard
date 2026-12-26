import { T } from '@lifeboard/canvas'
import { createShapePropsMigrationSequence, type NodeDefinition } from '@lifeboard/node-kit'
import { ListFilter } from 'lucide-react'
import { ListCard } from './ListCard'
import { LIST_TYPE, type ListProps } from './props'
import { savedLists } from './store'

const MIN_HEIGHT = 200

/** A List card: something to choose from, searched and filtered. The list is vault data; the card holds only which one it shows. */
export const listNodeDefinition: NodeDefinition<ListProps> = {
	type: LIST_TYPE,
	label: 'List',
	icon: '≣',
	toolbarIcon: ListFilter,
	props: {
		listId: T.string,
		autoHeight: T.boolean,
	},
	migrations: createShapePropsMigrationSequence({ sequence: [] }),
	defaultProps: () => ({ listId: '', autoHeight: true }),
	defaultSize: { w: 460, h: MIN_HEIGHT },
	autoHeight: { minHeight: MIN_HEIGHT },
	component: ListCard,
	getLabel: (shape) => savedLists.one(shape.props.listId)?.name ?? 'List',
}
