import { readFileSync } from 'node:fs'
import { criteria } from '@pos/shared'

/** A real filmable criterion from the checklist, so tests follow the content role's JSON. */
export const filmable = criteria.find((c) => c.filmable)!

/** Small real media files in test/fixtures. */
export const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)))
