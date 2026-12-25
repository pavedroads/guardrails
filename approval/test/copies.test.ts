import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const here = new URL('../', import.meta.url)
for (const line of readFileSync(new URL('copies/COPIES', here), 'utf8').split('\n').filter(l => l && !l.startsWith('#'))) {
  const [path, from, sum] = line.split(/\s+/)
  test(`${path} is still what ${from} has`, () => assert.equal(createHash('sha256').update(readFileSync(new URL(path!, here))).digest('hex'), sum))
}
