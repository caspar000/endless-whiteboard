export const LIST_TYPE = 'node.list'

export interface ListProps {
	/** The list this card shows, kept in the vault (`store.ts`), or '' until one is chosen or made. A copy of the card shows the same one. */
	listId: string
	/** See registry.tsx: `h` follows the card until a vertical handle pins it. */
	autoHeight: boolean
}
