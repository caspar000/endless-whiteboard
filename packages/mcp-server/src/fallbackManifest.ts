// GENERATED FILE — do not edit by hand.
//
// The MCP server's cold-start tool list: what it offers before a Lifeboard tab has connected
// and reported its live operations. Produced from the operation registry by
// `packages/node-kit/src/ops/manifest.test.ts`; regenerate with:
//
//     pnpm --filter @lifeboard/node-kit test -u

import type { OperationManifestEntry } from './protocol.js'

export const FALLBACK_MANIFEST: OperationManifestEntry[] = [
	{
		"id": "board.list",
		"title": "List boards",
		"description": "Every board in this workspace, most recently edited first. Start here: the ids returned are what every other operation means by boardId.",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "board.create",
		"title": "Create board",
		"description": "Makes a new, empty board and returns it. Opens it on screen unless told not to, so subsequent operations can omit boardId.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"name": {
					"type": "string",
					"description": "What to call it. Defaults to \"Untitled board\"."
				},
				"open": {
					"type": "boolean",
					"description": "Open the new board on screen. Defaults to true — a board nobody can see is rarely what was wanted."
				}
			},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "board.open",
		"title": "Open board",
		"description": "Brings a board on screen and waits for it to be ready. Only needed to change what the person watching sees — every other operation takes a boardId and opens it itself.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"boardId": {
					"type": "string",
					"description": "The board to open."
				}
			},
			"required": [
				"boardId"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "board.rename",
		"title": "Rename board",
		"description": "Changes a board’s name. Its contents and id are untouched.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"boardId": {
					"type": "string",
					"description": "The board to rename."
				},
				"name": {
					"type": "string",
					"description": "The new name."
				}
			},
			"required": [
				"boardId",
				"name"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "board.delete",
		"title": "Delete board",
		"description": "Permanently deletes a board and everything on it. THIS CANNOT BE UNDONE — it is not in the undo history. Requires confirm: true. Check with board.list first.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"boardId": {
					"type": "string",
					"description": "The board to delete."
				},
				"confirm": {
					"type": "boolean",
					"description": "Must be true. Set it only if deleting this board is what was actually asked for."
				}
			},
			"required": [
				"boardId",
				"confirm"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "node.types",
		"title": "List node types",
		"description": "Details about each type that can be put on a board: its label, whether it holds text, and its default size. The type *names* are already in node.insert’s schema, so this is not needed before creating something — reach for it when the size or text-handling matters, or to show the user what this board supports.",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "node.insert",
		"title": "Insert node",
		"description": "Puts a new node or shape on a board and returns its id. The type parameter lists everything available right now, so create straight away rather than checking first: the smart node types the enabled extensions provide, plus tldraw’s own shapes — \"text\" for a plain caption, \"note\" for a sticky, \"geo\" for a rectangle, \"frame\" for a titled region. Position is the centre in page coordinates; omit x and y to place it in the middle of the current view.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"type": {
					"type": "string",
					"description": "What to create. The listed values are the ones this board accepts right now — they change with which extensions are enabled, which is why they are in the schema rather than written in prose.",
					"enum": [
						"text",
						"note",
						"pinned-note",
						"geo",
						"frame"
					]
				},
				"text": {
					"type": "string",
					"description": "Initial text, for types where acceptsText is true. Markdown notes take markdown; a frame’s text is its title."
				},
				"x": {
					"type": "number",
					"description": "Page x of the node’s centre."
				},
				"y": {
					"type": "number",
					"description": "Page y of the node’s centre."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"type"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "node.find",
		"title": "Find nodes",
		"description": "Searches the shapes on a board and returns what matched, with their ids, labels, positions and property values. With no filters it returns everything. This is how to look at a board before changing it. Labels are titles only — a note’s label is its first line — so use node.get on a shape to read what it actually says.",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {
				"query": {
					"type": "string",
					"description": "Case-insensitive substring of the shape’s label (its title or text)."
				},
				"type": {
					"type": "string",
					"description": "Only shapes of this type. Not a closed set, unlike node.insert’s: a board can hold types an extension no longer offers, and those still have to be findable."
				},
				"hasProperty": {
					"type": "string",
					"description": "Only shapes carrying this property, by name or id — e.g. \"Price\". Matches whether or not the value is filled in."
				},
				"limit": {
					"type": "number",
					"description": "How many to return, at most 200. Defaults to 200."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "node.get",
		"title": "Get node",
		"description": "One shape in full: type, label, position, size, every property value it carries, and its text — the actual body of a note, not just the title node.find shows. Use this to read what a node says before acting on it.",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeId": {
					"type": "string",
					"description": "The shape’s id, from node.find."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"shapeId"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "node.update",
		"title": "Update node",
		"description": "Changes a node’s text, position or size. Only the values passed are touched. To change property values use property.set.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeId": {
					"type": "string",
					"description": "The shape to change."
				},
				"text": {
					"type": "string",
					"description": "Replacement text, for types that hold text."
				},
				"x": {
					"type": "number",
					"description": "New page x of the shape’s top-left corner."
				},
				"y": {
					"type": "number",
					"description": "New page y of the shape’s top-left corner."
				},
				"w": {
					"type": "number",
					"description": "New width."
				},
				"h": {
					"type": "number",
					"description": "New height."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"shapeId"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "node.delete",
		"title": "Delete node",
		"description": "Removes a shape from the board. Undoable, unlike board.delete — it goes into the board’s history.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeId": {
					"type": "string",
					"description": "The shape to delete."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"shapeId"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "node.image",
		"title": "Add image from URL",
		"description": "Downloads an image and places it on the board, returning the new shape id. Give a direct link to an image file (ending .png, .jpg, .webp and so on), not a link to the page it appears on. The image is fetched by the browser, so its host has to allow that — Wikimedia and most CDNs do. Position is the centre in page coordinates; omit x and y to place it in the middle of the current view.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"url": {
					"type": "string",
					"description": "Direct https URL of the image file."
				},
				"x": {
					"type": "number",
					"description": "Page x of the image’s centre."
				},
				"y": {
					"type": "number",
					"description": "Page y of the image’s centre."
				},
				"width": {
					"type": "number",
					"description": "Width to place it at, in page units. Omit to use the image’s own width, capped so a large picture does not swamp the board."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"url"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "node.config",
		"title": "Read node configuration",
		"description": "The settings a node carries beyond its text and position — for a table that is its source, columns, groupBy, sorts and layout. Read this before node.configure: the JSON it returns is exactly the shape node.configure expects back, so there is no need to guess the structure. Also returns the shape’s collection, if it gathers.",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeId": {
					"type": "string",
					"description": "The shape to read."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"shapeId"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "node.configure",
		"title": "Configure node",
		"description": "Changes a node’s settings — a table’s source, columns, groupBy, sorts or layout, for example. Pass config as a JSON object of only the keys you want to change; the rest are left alone. Read node.config first to see the exact structure. Every value is validated against the node type’s own schema, so a wrong shape is refused with the reason rather than written.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeId": {
					"type": "string",
					"description": "The shape to configure."
				},
				"config": {
					"type": "string",
					"description": "JSON object of settings to change, merged over the current ones. Only top-level keys are merged — send a whole object for a nested key such as \"source\" or \"layout\"."
				},
				"collection": {
					"type": "string",
					"description": "JSON object making this shape gather others: {source, view, op, property}. Send \"null\" to stop it gathering. Any shape can carry one, not just a table."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"shapeId"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "property.list",
		"title": "List properties",
		"description": "The properties defined on a board — the columns a table can show and node.find can filter by. Any shape may carry any of them.",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "property.create",
		"title": "Create property",
		"description": "Defines a property on a board so shapes can carry it. Returns the existing definition unchanged if one with this name already exists, so it is safe to call before every write.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"name": {
					"type": "string",
					"description": "What it is called, e.g. \"Price\". The id is derived from this."
				},
				"type": {
					"type": "string",
					"description": "The kind of value. \"financial\" is money and needs a unit; \"rating\" is 1–5; \"status\" tracks stages.",
					"enum": [
						"text",
						"number",
						"financial",
						"date",
						"checkbox",
						"link",
						"select",
						"status",
						"multiSelect",
						"rating",
						"progress"
					]
				},
				"unit": {
					"type": "string",
					"description": "Currency code for financial (\"USD\", \"GEL\"), or a display unit for number (\"kg\")."
				},
				"options": {
					"type": "array",
					"description": "The choices, for select, status and multiSelect.",
					"items": {
						"type": "string"
					}
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"name",
				"type"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "property.set",
		"title": "Set property value",
		"description": "Writes a property value on a shape, creating nothing — the property must already exist (property.create). Values are given as text and read according to the property’s type: \"2399\" for a number, \"true\" for a checkbox, a comma-separated list for multiSelect. An empty string clears the value but keeps the property attached.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeId": {
					"type": "string",
					"description": "The shape to write on."
				},
				"property": {
					"type": "string",
					"description": "The property, by name or id."
				},
				"value": {
					"type": "string",
					"description": "The value, as text. Read according to the property’s type."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"shapeId",
				"property",
				"value"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "property.layout",
		"title": "Read card layout",
		"description": "How a shape’s property card is laid out, as YAML: rows of left/center/right slots holding properties, tables, separators and text. `layout` is null when the card uses the automatic layout; `automatic` is that layout written out, a good starting point for property.set-layout. `view` is \"display\" (the layout) or \"source\" (every property with its name).",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeId": {
					"type": "string",
					"description": "The shape whose card to read."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"shapeId"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "property.set-layout",
		"title": "Set card layout",
		"description": "Lays out the property cards of one or more shapes, from YAML. Each shape gets its own copy. Example:\n\nwidth: 260            # or fit, full\nrows:\n  - center: { property: Price, size: xl, weight: bold }\n    right: { property: Link, as: icon }\n  - separator\n  - left: [{ property: Type, as: badge }, { property: Status, as: badge }]\n  - table: [Weight, Colour]\n\nProperty keys: as (text, badge, chip, icon, bar, stars, checkbox, by type), size (s, m, l, xl), weight (regular, bold), showName, decimals, symbol, date (short, medium, long). Rows take align (top, middle, bottom, baseline). An empty layout goes back to the automatic one. Errors come back with their line numbers and nothing is written.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeIds": {
					"type": "array",
					"description": "The shapes to lay out.",
					"items": {
						"type": "string"
					}
				},
				"layout": {
					"type": "string",
					"description": "The layout as YAML, properties by name. Empty for the automatic layout."
				},
				"view": {
					"type": "string",
					"description": "Also switch the cards to \"display\" or \"source\". Defaults to display, where a layout shows.",
					"enum": [
						"display",
						"source"
					]
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"shapeIds",
				"layout"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "relation.connect",
		"title": "Connect two nodes",
		"description": "Draws an arrow from one shape to another, which is how this app records a relation — tables and collections can then follow it. Returns the arrow’s id, which relation.delete takes.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"from": {
					"type": "string",
					"description": "The shape the arrow starts at."
				},
				"to": {
					"type": "string",
					"description": "The shape it points at."
				},
				"hidden": {
					"type": "boolean",
					"description": "Create it hidden. A hidden relation is a real one: tables, collections and expressions follow it exactly as they follow a visible one. It is simply not drawn, which is how a busy board stays readable. Defaults to false."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"from",
				"to"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "relation.list",
		"title": "List relations",
		"description": "The relations on a board, as from/to pairs with labels. Pass a shapeId to get only the ones touching it — that is how to answer \"what is connected to this?\".",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeId": {
					"type": "string",
					"description": "Only relations touching this shape. Omit for every relation on the board."
				},
				"direction": {
					"type": "string",
					"description": "With shapeId: \"out\" for arrows leaving it, \"in\" for arrows pointing at it, \"either\" for both. Defaults to either.",
					"enum": [
						"in",
						"out",
						"either"
					]
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "relation.set-hidden",
		"title": "Show or hide a relation",
		"description": "Draws a relation or stops drawing it, without changing what it connects. A hidden relation is a real one: tables, collections and expressions follow it exactly as they follow a visible one. It is simply not drawn, which is how a busy board stays readable. Use it to tidy a board that has become a ball of arrows.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"relationId": {
					"type": "string",
					"description": "The arrow’s id, as relation.connect and relation.list return it."
				},
				"hidden": {
					"type": "boolean",
					"description": "True to stop drawing it, false to draw it again."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"relationId",
				"hidden"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "relation.delete",
		"title": "Delete relation",
		"description": "Removes a relation by deleting its arrow. Takes the arrow id from relation.connect or relation.list, not the ids of the shapes it joined.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"relationId": {
					"type": "string",
					"description": "The arrow’s id."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"relationId"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "board.query",
		"title": "Query a board",
		"description": "Summarises the shapes on a board — \"what do the prices come to?\", \"how many are done?\". Returns the value and the rows that went into it. For simply listing shapes, node.find is more direct.",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {
				"property": {
					"type": "string",
					"description": "The property to summarise, by name or id. Omit to count rows rather than summarise a value."
				},
				"op": {
					"type": "string",
					"description": "What to work out: sum, avg, min, max, median, or one of the count/percent variants. Defaults to count.",
					"enum": [
						"count",
						"countValues",
						"countUnique",
						"countEmpty",
						"countNotEmpty",
						"percentEmpty",
						"percentNotEmpty",
						"sum",
						"avg",
						"median",
						"min",
						"max",
						"range",
						"earliest",
						"latest"
					]
				},
				"shapeType": {
					"type": "string",
					"description": "Only count shapes of this type. Omit for every shape on the board."
				},
				"filterProperty": {
					"type": "string",
					"description": "Restrict to shapes whose value for this property matches the filter."
				},
				"filterOp": {
					"type": "string",
					"description": "How to compare — defaults to isNotEmpty, which needs no filterValue.",
					"enum": [
						"isNotEmpty",
						"isEmpty",
						"is",
						"isNot",
						"contains",
						"doesNotContain",
						"gt",
						"gte",
						"lt",
						"lte",
						"before",
						"after"
					]
				},
				"filterValue": {
					"type": "string",
					"description": "The value to compare against. Read as a number when it looks like one, so \"100\" works for gt and lt."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "view.select",
		"title": "Select shapes",
		"description": "Selects shapes and, unless told not to, moves the view to them. Use it after creating or changing things so the person watching can see what was done.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeIds": {
					"type": "array",
					"description": "The shapes to select. A single id may be passed on its own.",
					"items": {
						"type": "string"
					}
				},
				"zoom": {
					"type": "boolean",
					"description": "Move the camera to fit the selection. Defaults to true."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"shapeIds"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "view.relations",
		"title": "Show or hide the board’s relations",
		"description": "How much of a board’s wiring is drawn. This is a view of the board, not a change to it — no relation is created, deleted or altered, and everything that follows arrows keeps working either way. \"none\" — No arrows are drawn. Everything they feed still adds up. \"normal\" — Hidden relations stay hidden; the rest are drawn. \"all\" — Every relation is drawn, hidden ones dashed — how to find one you hid. Set \"all\" before showing someone a board whose relations are hidden, or they will be looking at wiring that isn’t there.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"view": {
					"type": "string",
					"description": "Which of the three states to put the board in.",
					"enum": [
						"none",
						"normal",
						"all"
					]
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [
				"view"
			],
			"additionalProperties": false
		}
	},
	{
		"id": "view.look",
		"title": "Look at the board",
		"description": "Renders the board — or some shapes on it — to a picture and hands it back, so you can see it rather than infer it from coordinates. Use this whenever the answer depends on what something *looks like*: what a photo or diagram shows, whether a layout is aligned or overlapping, what somebody drew by hand, or what colour things are. Pass shapeIds to look at particular shapes (this is how to see an image on the board), or region: \"viewport\" for what the user can see right now, \"selection\" for what they have selected, \"board\" for everything. Costs tokens like any image, so look once at the right thing rather than repeatedly at everything.",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {
				"shapeIds": {
					"type": "array",
					"description": "The shapes to render, from node.find. A single id may be passed on its own. Omit to use region.",
					"items": {
						"type": "string"
					}
				},
				"region": {
					"type": "string",
					"description": "What to render when no shapeIds are given. \"board\" (the default) is everything, \"viewport\" is what is on screen, \"selection\" is what the user has selected.",
					"enum": [
						"board",
						"viewport",
						"selection"
					]
				},
				"size": {
					"type": "number",
					"description": "Longest side of the returned image in pixels — between 200 and 2400, 1200 by default. Larger reads finer detail and costs more."
				},
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "view.selection",
		"title": "Read the selection",
		"description": "What the user has selected on screen right now, with the same detail node.find returns. This is how to answer \"these ones\" — when someone says \"name these images\" or \"tidy this up\", the selection is what they are pointing at. Returns an empty list when nothing is selected.",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "view.zoom-fit",
		"title": "Zoom to fit",
		"description": "Frames everything on the board, so the whole thing is visible at once.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"boardId": {
					"type": "string",
					"description": "Which board to act on. Omit to use the board currently open on screen. Passing one opens it if it is not already."
				}
			},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "agent.skill.open",
		"title": "Open an agent skill",
		"description": "Returns the instructions of an agent skill, which the user keeps for one kind of task. When a request fits one of these, open it before you start and follow it. Once in a conversation is enough. Without skill it lists them.\nThere are none now.",
		"readOnly": true,
		"inputSchema": {
			"type": "object",
			"properties": {
				"skill": {
					"type": "string",
					"description": "The agent skill, by name."
				}
			},
			"required": [],
			"additionalProperties": false
		}
	},
	{
		"id": "agent.skill.write",
		"title": "Write an agent skill",
		"description": "Proposes a new agent skill or a change to one, for the user to accept. Only when they ask for it. Agent skills are instructions to you for one kind of task, and have nothing to do with the skills on a skill tree. Open one before you change it. For a small change give old and new instead of the whole text.",
		"readOnly": false,
		"inputSchema": {
			"type": "object",
			"properties": {
				"skill": {
					"type": "string",
					"description": "The one to change, by name. Leave it out for a new one."
				},
				"name": {
					"type": "string",
					"description": "Its name, in a few words: \"Weekly review\". Required for a new one."
				},
				"when": {
					"type": "string",
					"description": "When to use it, in one line of at most 200 characters: \"Sum up the week from the journal and the practice log.\" You decide by this line. Required for a new one."
				},
				"text": {
					"type": "string",
					"description": "All of its instructions, in markdown. Required for a new one."
				},
				"old": {
					"type": "string",
					"description": "A part of the instructions to replace, word for word. It must be there once."
				},
				"new": {
					"type": "string",
					"description": "What goes in place of old."
				}
			},
			"required": [],
			"additionalProperties": false
		}
	}
]
