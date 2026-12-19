import { getIconBridge } from '@lifeboard/node-kit'

/** An icon of the app's catalogue, by name (`IconBridge`). */
export function CatalogueIcon(props: { name: string; size?: number; strokeWidth?: number }) {
	const { Icon } = getIconBridge()
	return <Icon {...props} />
}

/** The catalogue's inline chooser. */
export function InlineIconPicker(props: { value: string; onPick: (name: string | null) => void }) {
	const { IconPicker } = getIconBridge()
	return <IconPicker {...props} />
}
