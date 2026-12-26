import { cpSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))
cpSync(here('../static'), here('../dist'), { recursive: true })
