import type { NodeBaseProps } from '@lifeboard/node-kit'
import type { TopicProps } from './topics/definition'

/** Registers `node.topic` with the canvas's closed shape union, for the package that owns it. */
declare module '@tldraw/tlschema' {
	interface TLGlobalShapePropsMap {
		'node.topic': TopicProps & NodeBaseProps
	}
}
