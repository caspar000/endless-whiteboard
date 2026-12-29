import type { Editor } from '@lifeboard/canvas'
import { getBoardBridge, type BoardBridge } from './boardBridge'
import { registerCommand, type Command, type CommandContext } from './commands'
import { isExtensionEnabled, subscribeToNodeDefinitions } from './registry'

/**
 * Operations: the command table's sibling, for callers that are not a person at a keyboard.
 *
 * A `Command` is deliberately a *button* — `run(ctx)` takes no arguments and returns nothing
 * (`commands.ts`), which is exactly right for a palette row and exactly wrong for an agent. An agent
 * needs to say "create a note titled X at (80,140) with Price=2399, connect it to Y, and give me back
 * its id": named arguments in, a structured answer out, and a failure it can read and act on.
 *
 * So this is a second table with the same discipline — one registry every programmatic surface reads
 * as a view (the MCP server first; drill-in palette commands and a scripting API later) — rather than
 * a widening of `Command`, whose ids and shape are frozen by everything already reading them.
 *
 * The two tables are joined in one direction only, by `commandFromOperation`: new capability is
 * authored here once and *projected* onto a command, never written twice.
 */

// ---------------------------------------------------------------------------
// Parameters
// ---------------------------------------------------------------------------

export type ParamType = 'string' | 'number' | 'boolean' | 'string[]'

export interface ParamSpec {
	type: ParamType
	/**
	 * Written for the agent reading it, not as a form label — this is the entire UX of a tool call.
	 * Say what the value means and what happens when it is omitted.
	 */
	description: string
	/** Absent means optional. Optional params arrive as `undefined`, never as a default. */
	required?: boolean
	/** A closed set, when there is one. Narrows the argument's *type* as well as validating it. */
	choices?: readonly string[]
	/**
	 * A closed set that is only knowable at manifest time, read fresh whenever the schema is built.
	 *
	 * This exists because of what it costs an agent not to have it. The set of node types depends on
	 * which extensions are enabled, so it cannot be written in the source as `choices` — and without
	 * it in the schema the model's only way to learn a type name is to *call a tool and read the
	 * answer*, which turns "add a note" into two round trips and a paragraph of reasoning about
	 * whether the type it wants exists. The registry already knows; this is how the schema says so.
	 *
	 * Deliberately **not** validated in `coerceArgs`, unlike `choices`. The operation itself refuses
	 * an unusable value with a sentence naming the alternatives, which is a better answer than a
	 * schema violation — and the schema is a snapshot, so an extension switched off mid-conversation
	 * would otherwise turn a stale enum into a dead end rather than a correction.
	 *
	 * It is also the reason `subscribeToNodeDefinitions(invalidate)` below matters: the manifest is
	 * re-announced when the node registry changes, so the enum a model is holding stays current.
	 *
	 * Given the open board's editor when the caller has one (the palette does), so a choice that only
	 * makes sense on this board (a tree it shows) can be narrowed to it. The manifest has no board.
	 */
	liveChoices?: (editor?: Editor | null) => readonly string[]
}

export type Params = Readonly<Record<string, ParamSpec>>

/** Flattens an intersection so a mismatch reports one object instead of `A & B`. */
type Prettify<T> = { [K in keyof T]: T[K] } & {}

type StringValue<P extends ParamSpec> = P extends { choices: readonly (infer C extends string)[] }
	? C
	: string

type ValueOf<P extends ParamSpec> = P['type'] extends 'string'
	? StringValue<P>
	: P['type'] extends 'number'
		? number
		: P['type'] extends 'boolean'
			? boolean
			: P['type'] extends 'string[]'
				? string[]
				: never

type RequiredKeys<P extends Params> = {
	[K in keyof P]: P[K]['required'] extends true ? K : never
}[keyof P]

/**
 * The argument object a `Params` describes, as a TypeScript type.
 *
 * This is the point of declaring parameters as data rather than as hand-written JSON Schema: the
 * type `run` receives and the schema the agent is shown are generated from one declaration, so they
 * cannot drift. Writing the schema by hand would make it unchecked strings, and getting it subtly
 * wrong is invisible until an agent sends the argument you didn't mean.
 */
export type Args<P extends Params> = Prettify<
	{ [K in RequiredKeys<P>]: ValueOf<P[K]> } & {
		[K in Exclude<keyof P, RequiredKeys<P>>]?: ValueOf<P[K]>
	}
>

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

/**
 * A picture an operation is handing back, for a caller that can show one to a model.
 *
 * The reason this exists at all: an agent could read a board's *structure* — ids, labels, positions,
 * property values — and could not see it. Ten images with no name were ten rows of coordinates, and
 * "what is in this picture" was unanswerable however many times it read the shape. JSON has no way to
 * carry pixels, so results grew a second channel rather than a base64 string in a field the transport
 * would have had to guess the meaning of.
 *
 * Base64 without the `data:` prefix: that is the shape both the MCP content block and the Anthropic
 * one want, and it matches `PromptImage` going the other way.
 */
export interface OperationImage {
	/** `image/png`, `image/webp`, … */
	mediaType: string
	/** Base64 payload, no `data:` prefix. */
	data: string
}

/**
 * Every operation answers, and none of them throw.
 *
 * `ok: false` is a *normal* answer — "no board is open", "no shape with that id" — the same
 * discipline `fetchExchangeRates` follows by returning `null` rather than rejecting
 * (`PlatformAdapter.ts`). An agent that receives a sentence can act on it; one that receives a stack
 * trace can only give up. `runOperation` is the choke point that turns a thrown error into one of
 * these, so an operation *may* throw — it just never gets to surface that way.
 */
export type OperationResult =
	| { ok: true; data: JsonValue; images?: OperationImage[] }
	| { ok: false; error: string }

/**
 * A successful answer, optionally with pictures.
 *
 * `data` is still the whole of what most operations return; `images` is additive and every existing
 * caller ignores it. A transport that cannot show an image should say so in `data` rather than drop
 * it silently, which is why `view.look` also reports the size and shape count it rendered.
 */
export function ok(data: JsonValue, images?: readonly OperationImage[]): OperationResult {
	return { ok: true, data, ...(images?.length ? { images: [...images] } : {}) }
}

export function fail(error: string): OperationResult {
	return { ok: false, error }
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

/**
 * What an operation runs against. Built fresh per invocation and never stored — the same rule
 * `CommandContext` states, for the same reason: an operation must not be able to act on a board that
 * has since closed.
 */
export interface OperationContext {
	/** The board the user is looking at; `null` on Home, Settings and Help. */
	editor: Editor | null
	/** Board-level capability, so an operation can target a board other than the active one. */
	boards: BoardBridge
	/** An agent is calling, not a person (`runForAgent`). */
	agent?: boolean
	/** An agent proposed it and the person has said yes (`acceptProposal`). */
	accepted?: boolean
	/** The message an agent in the app's own panel is answering, when it was sent, and its conversation once that has an id. */
	asked?: { text: string; at: number; chat: string | null }
}

/** What an operation would do, for the person to say yes or no to. */
export type Proposed = { title: string; changes: readonly string[] } | { refuse: string }

/**
 * The context for the active board, or `null` when the host installed no `BoardBridge`.
 *
 * Both invokers go through this — the agent bridge and `commandFromOperation` — so there is one
 * answer to "what can an operation see", rather than each caller assembling its own.
 */
export function createOperationContext(editor: Editor | null): OperationContext | null {
	const boards = getBoardBridge()
	return boards ? { editor, boards } : null
}

// ---------------------------------------------------------------------------
// The operation
// ---------------------------------------------------------------------------

export interface Operation<P extends Params = Params> {
	/**
	 * Namespaced and stable: `board.create`, `node.insert`, `relation.connect`. Frozen once shipped,
	 * exactly like a command id — this is the name an agent's saved prompt references, so renaming
	 * one silently breaks work that already exists.
	 */
	id: string
	/** Short and imperative, for a human reading a log of what an agent did: "Insert node". */
	title: string
	/**
	 * What this does, when to reach for it, and what it returns. Required, unlike a command's
	 * (absent) description: an agent chooses a tool by reading this and nothing else.
	 */
	description: string
	/** Goes after `description` and is read fresh for every manifest, as `ParamSpec.liveChoices` is, for what depends on the person's own data. */
	liveDescription?: () => string
	params: P
	/**
	 * Whether this only reads. Defaults to mutating, because assuming a new operation is safe is the
	 * expensive direction to be wrong in. Lets a host offer a read-only session, and maps onto MCP's
	 * `readOnlyHint`.
	 */
	readOnly?: boolean
	/**
	 * For a change an agent may not make by itself, to a skill tree, a test, a flashcard: called instead of
	 * `run` when an agent asks for it, to say what would change. That waits for the person (`proposals.ts`),
	 * and `run` runs when they accept. `null` runs it at once, for arguments that need no asking. Refuse
	 * here what `run` would refuse, so the agent hears it while it can still put it right.
	 */
	propose?: (ctx: OperationContext, args: Args<P>) => Proposed | null | Promise<Proposed | null>
	run: (ctx: OperationContext, args: Args<P>) => Promise<OperationResult>
}

/**
 * An operation with its params type erased, so operations with different parameters can share one
 * table — `Operation` is invariant in `P` (`run` is contravariant in its args), so there is no common
 * supertype to declare the map as. The same problem `NodeDefinition<never>` has, solved the same way.
 *
 * The erasure is safe *because* arguments never arrive typed: they come off a socket as JSON and go
 * through `coerceArgs`, which validates them against the declared `params` at runtime. The cast
 * discards a compile-time guarantee that was never available at the call site anyway.
 */
export type RegisteredOperation = Operation<Params>

/**
 * Registers the params type before erasing it — the author's operation is fully checked against
 * `Operation<P>`, and `run` sees precisely typed args. The blessed cast, as `defineNode` is for
 * node definitions.
 */
export function defineOperation<P extends Params>(op: Operation<P>): RegisteredOperation {
	return op as unknown as RegisteredOperation
}

// ---------------------------------------------------------------------------
// The registry — deliberately `commands.ts`'s twin; read that file alongside this one
// ---------------------------------------------------------------------------

const operations = new Map<string, RegisteredOperation>()

/** Which extension registered each operation. Ownerless operations are core and cannot toggle off. */
const ownerById = new Map<string, string>()

const listeners = new Set<() => void>()

let visibleCache: RegisteredOperation[] | null = null

function invalidate(): void {
	visibleCache = null
	for (const listener of listeners) listener()
}

// Enablement lives in the node registry's store, and toggling an extension changes what should be
// offered here too — so chain its notifications rather than duplicating the state, exactly as the
// command registry does.
subscribeToNodeDefinitions(invalidate)

/**
 * Notifies on any change to the offered set. The MCP server subscribes to this to re-announce its
 * tool list (`notifications/tools/list_changed`) when an extension is toggled mid-session.
 */
export function subscribeToOperations(listener: () => void): () => void {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

/** Replace-by-id, for the HMR reason spelled out on `registerCommand`. */
export function registerOperation(op: RegisteredOperation, owner?: string): void {
	operations.set(op.id, op)
	if (owner !== undefined) ownerById.set(op.id, owner)
	else ownerById.delete(op.id)
	invalidate()
}

export function getOperation(id: string): RegisteredOperation | undefined {
	return operations.get(id)
}

/** Every registered operation in registration order, regardless of extension enablement. */
export function getOperations(): RegisteredOperation[] {
	return [...operations.values()]
}

/**
 * The operations a caller should be offered: those whose owning extension is enabled. Stable
 * snapshot between changes, so a `useSyncExternalStore` consumer does not loop.
 */
export function getVisibleOperations(): RegisteredOperation[] {
	visibleCache ??= [...operations.values()].filter((op) => {
		const owner = ownerById.get(op.id)
		return owner === undefined || isExtensionEnabled(owner)
	})
	return visibleCache
}

/** Used by tests to get a clean slate. Pair with `clearNodeRegistry`/`clearExtensionRegistry`. */
export function clearOperationRegistry(): void {
	operations.clear()
	ownerById.clear()
	invalidate()
}

// ---------------------------------------------------------------------------
// JSON Schema — the one place that dialect is spoken
// ---------------------------------------------------------------------------

export interface JsonSchemaProperty {
	type: 'string' | 'number' | 'boolean' | 'array'
	description: string
	enum?: string[]
	items?: { type: 'string' }
}

export interface JsonSchemaObject {
	type: 'object'
	properties: Record<string, JsonSchemaProperty>
	required: string[]
	/**
	 * An argument nobody declared is a mistake worth reporting. Silently dropping it is how an agent
	 * comes to believe it set a property that was never set, and then reasons on top of that.
	 */
	additionalProperties: false
}

export function toJsonSchema(params: Params): JsonSchemaObject {
	const properties: Record<string, JsonSchemaProperty> = {}
	const required: string[] = []
	for (const [name, spec] of Object.entries(params)) {
		const property: JsonSchemaProperty =
			spec.type === 'string[]'
				? { type: 'array', description: spec.description, items: { type: 'string' } }
				: { type: spec.type, description: spec.description }
		// A live set wins over a written one; no param declares both, and if one ever did the runtime
		// answer is the truthful one.
		const live = spec.liveChoices?.()
		if (live?.length) property.enum = [...live]
		else if (spec.choices) property.enum = [...spec.choices]
		properties[name] = property
		if (spec.required) required.push(name)
	}
	return { type: 'object', properties, required, additionalProperties: false }
}

/** An operation as a tool description — what the MCP server turns into its tool list. */
export interface OperationManifestEntry {
	id: string
	title: string
	description: string
	readOnly: boolean
	inputSchema: JsonSchemaObject
}

/**
 * The offered operations, described. This is the whole contract the server needs, which is what lets
 * the server contain no list of tools: an extension that contributes operations contributes tools.
 */
export function operationManifest(): OperationManifestEntry[] {
	return getVisibleOperations().map((op) => ({
		id: op.id,
		title: op.title,
		description: op.liveDescription ? `${op.description}\n${op.liveDescription()}` : op.description,
		readOnly: op.readOnly === true,
		inputSchema: toJsonSchema(op.params),
	}))
}

// ---------------------------------------------------------------------------
// Argument validation — the real safety boundary
// ---------------------------------------------------------------------------

export type CoercedArgs =
	| { ok: true; args: Record<string, string | number | boolean | string[]> }
	| { ok: false; error: string }

/**
 * Turns whatever came off the wire into the declared arguments, or says why it can't.
 *
 * Two coercions are deliberate, and both exist because the alternative costs an agent a full
 * round trip to learn something it could not have known from the schema:
 *
 * - a numeric string where a number is declared (`"140"` → `140`), and
 * - a lone string where a list is declared (`"urgent"` → `["urgent"]`).
 *
 * Booleans are pointedly **not** coerced from strings. `"false"` is a non-empty string and therefore
 * truthy, so every plausible rule either silently inverts the caller's intent or invents a
 * string-literal dialect; rejecting it and saying so is the only honest option.
 */
export function coerceArgs(params: Params, raw: unknown): CoercedArgs {
	if (raw === null || raw === undefined) raw = {}
	if (typeof raw !== 'object' || Array.isArray(raw)) {
		return { ok: false, error: 'Arguments must be an object.' }
	}

	const input = raw as Record<string, unknown>
	const args: Record<string, string | number | boolean | string[]> = {}

	for (const key of Object.keys(input)) {
		if (!(key in params)) {
			const known = Object.keys(params)
			return {
				ok: false,
				error: `Unknown argument "${key}". Accepted: ${known.length ? known.join(', ') : '(none)'}.`,
			}
		}
	}

	for (const [name, spec] of Object.entries(params)) {
		const value = input[name]
		if (value === undefined || value === null) {
			if (spec.required) return { ok: false, error: `Missing required argument "${name}".` }
			continue
		}

		switch (spec.type) {
			case 'string': {
				if (typeof value !== 'string') {
					return { ok: false, error: `"${name}" must be a string.` }
				}
				if (spec.choices && !spec.choices.includes(value)) {
					return {
						ok: false,
						error: `"${name}" must be one of: ${spec.choices.join(', ')}. Got "${value}".`,
					}
				}
				args[name] = value
				break
			}
			case 'number': {
				const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
				if (typeof num !== 'number' || !Number.isFinite(num)) {
					return { ok: false, error: `"${name}" must be a finite number.` }
				}
				args[name] = num
				break
			}
			case 'boolean': {
				if (typeof value !== 'boolean') {
					return { ok: false, error: `"${name}" must be true or false, not a string.` }
				}
				args[name] = value
				break
			}
			case 'string[]': {
				const list = typeof value === 'string' ? [value] : value
				if (!Array.isArray(list) || list.some((item) => typeof item !== 'string')) {
					return { ok: false, error: `"${name}" must be an array of strings.` }
				}
				args[name] = list as string[]
				break
			}
		}
	}

	return { ok: true, args }
}

// ---------------------------------------------------------------------------
// Invocation
// ---------------------------------------------------------------------------

/**
 * The one way an operation is invoked from outside — look up, gate, validate, run, and turn anything
 * that goes wrong into a readable `ok: false`.
 *
 * Callers (the agent bridge, and later a scripting API) must go through this rather than reaching
 * for `op.run`, because everything that makes an unvalidated JSON payload safe to pass to a typed
 * `run` happens here.
 */
export async function runOperation(
	id: string,
	ctx: OperationContext,
	raw: unknown
): Promise<OperationResult> {
	const op = operations.get(id)
	if (!op) return fail(`Unknown operation "${id}".`)

	// Distinguished from "unknown" on purpose: an agent told the operation exists but is switched off
	// can ask the user to turn the extension back on. "Unknown" would send it hunting for a typo.
	if (!getVisibleOperations().includes(op)) {
		return fail(`"${id}" is unavailable: the extension that provides it is switched off.`)
	}

	const coerced = coerceArgs(op.params, raw)
	if (!coerced.ok) return fail(coerced.error)

	try {
		return await op.run(ctx, coerced.args as never)
	} catch (error) {
		return fail(error instanceof Error ? error.message : String(error))
	}
}

// ---------------------------------------------------------------------------
// The join with the command table
// ---------------------------------------------------------------------------

/**
 * The arguments a caller has to supply, in declaration order.
 *
 * The seam an argument-collecting surface generates itself from, rather than hand-writing a form per
 * operation: the palette's drill-in pages are one page per entry, rendered from `spec` — its
 * `choices`/`liveChoices` become rows, its `type` decides whether a page is a list or a field, and
 * its `description` is the prompt (it is already written for a reader deciding what to give it).
 *
 * Empty means the operation is a button, and `commandFromOperation` makes one that just runs.
 */
export function requiredParams(op: RegisteredOperation): { name: string; spec: ParamSpec }[] {
	return Object.entries(op.params)
		.filter(([, spec]) => spec.required)
		.map(([name, spec]) => ({ name, spec }))
}

/**
 * Projects an operation onto a `Command`, so capability that both an agent and a person should have
 * is authored once. The direction is fixed: operations are the richer table, and a command is the
 * view of one.
 *
 * An operation with required parameters still becomes a command, and that command is a **doorway**
 * rather than an invocation. A surface that can collect arguments checks `requiredParams` first and
 * opens its own pages — that is what the palette does, generating them from `params`. Anything else
 * gets `run`, which can only report that arguments are missing: it invokes the operation with none
 * and logs the refusal the operation itself returns. Deliberately not a throw and not a silent
 * no-op — `run` is reached from a keypress handler, which must not throw, and a command that does
 * nothing at all with no explanation is the harder bug to find.
 *
 * Command ids stay frozen: a projected command has the operation's id, so one capability has one
 * name in both tables.
 */
export function commandFromOperation(
	op: RegisteredOperation,
	over: Partial<Pick<Command, 'title' | 'group' | 'icon' | 'kbd' | 'when'>> = {}
): Command {
	return {
		id: op.id,
		title: op.title,
		...over,
		run: (ctx: CommandContext) => {
			const opCtx = createOperationContext(ctx.editor)
			// No bridge means the host never installed one; a command has nowhere to report that, and
			// failing silently beats throwing out of a keypress handler.
			if (!opCtx) return
			void runOperation(op.id, opCtx, {}).then((result) => {
				if (!result.ok) console.warn(`Command "${op.id}" did not run — ${result.error}`)
			})
		},
	}
}

/** Registers a zero-argument operation as a command too, keeping one id across both tables. */
export function registerOperationAsCommand(
	op: RegisteredOperation,
	over?: Partial<Pick<Command, 'title' | 'group' | 'icon' | 'kbd' | 'when'>>,
	owner?: string
): void {
	registerCommand(commandFromOperation(op, over), owner)
}
