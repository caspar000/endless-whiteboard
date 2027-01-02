import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { getCommands, getExtensions, titleCase } from '@lifeboard/node-kit'
import { expect, it } from 'vitest'
import './extensions'

/** Every title the app shows is in title case (AGENTS.md, *Titles*). */

/** Whole sentences that sit where a heading does. */
const SENTENCES = new Set(['That was the last card', 'No questions yet', 'This quest isn’t here', 'You don’t practise this tree yet'])

const wrong = (titles: readonly string[]): string[] => titles.filter((t) => titleCase(t) !== t)

it('names extensions, their pages, panels and settings, and the groups of ⌘K in title case', () => {
	const extensions = getExtensions()
	expect(extensions.length).toBeGreaterThan(10)
	expect(wrong(extensions.flatMap((e) => [e.name, e.settings?.title ?? '', ...(e.pages ?? []).flatMap((p) => [p.label, p.group?.label ?? '']), ...(e.panels ?? []).flatMap((p) => [p.label, p.group.label])]))).toEqual([])
	expect(wrong([...new Set(getCommands().map((c) => c.group ?? ''))])).toEqual([])
})

it('writes headings in title case', () => {
	const root = execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim()
	const files = execSync("git ls-files 'packages/*.tsx' 'apps/web/src/*.tsx'", { cwd: root, encoding: 'utf8' }).trim().split('\n')
	// The canvas is a fork with texts of its own.
	const headings = files.filter((f) => !f.startsWith('packages/canvas')).flatMap((f) => [...readFileSync(`${root}/${f}`, 'utf8').matchAll(/<h[1-4]\b[^>]*>\s*([^<>{}]*[^<>{}\s])\s*<\/h[1-4]>/g)].map((m) => m[1]!.replace('&amp;', '&')))
	expect(headings.length).toBeGreaterThan(50)
	expect(wrong(headings.filter((h) => !SENTENCES.has(h) && !/[.?!…]$/.test(h)))).toEqual([])
})
