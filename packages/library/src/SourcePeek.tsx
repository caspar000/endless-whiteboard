import { useValue } from '@lifeboard/canvas'
import { lazy, Suspense } from 'react'
import { readLink } from './links'
import { filePages } from './places'
import { librarySources, type Source } from './store'

const BookPane = lazy(() => import('@lifeboard/book-reader').then((m) => ({ default: m.BookPane })))

/** The pages a link names, for beside something that is about them. Nothing for a link that names no page of a PDF. */
export function SourcePeek({ link }: { link: string }) {
	const source = useValue<Source | undefined>('lifeboard:library-peek', () => librarySources.one(readLink(link)?.sourceId ?? ''), [link])
	const { from = 0, to = 0 } = readLink(link) ?? {}
	if (!from || source?.kind !== 'book' || source.format !== 'pdf' || !source.fileSrc) return null
	const pages = filePages(source, from, to)
	return (
		<Suspense>
			<BookPane key={link} fileSrc={source.fileSrc} fileName={source.fileName} format="pdf" startAt={String(pages.from)} pages={pages} sayPage={(page) => String(page - source.offset)} />
		</Suspense>
	)
}
