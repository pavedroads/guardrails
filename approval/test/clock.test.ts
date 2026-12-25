import assert from 'node:assert/strict'
import { generateKeyPairSync, sign as ecdsa } from 'node:crypto'
import { test } from 'node:test'
import { Clock, inTime } from '../clock.ts'
import { permitImage } from '../permit.ts'
import { begin } from './begin.ts'
import { fakeRegistry } from './fake-registry.ts'

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), MINUTE = 60_000, THEIRS = Date.parse('2026-12-25T04:00:00Z')

test('The clock of the approval machine and GitHub\'s stand two minutes apart: no permit is signed, and it goes on by itself once the clock is right', async t => {
  const store = await fakeRegistry(true)
  t.after(() => store.close())
  let ours = THEIRS, steady = 0, signed = 0
  const clock = new Clock(() => ours, () => steady), image = store.image('pavedroads/refunds', { layers: ['one'] })
  const key = inTime({ sign: async (bytes: Buffer) => { signed++; return ecdsa('sha256', bytes, privateKey) }, publicKey: async () => publicKey.export({ type: 'spki', format: 'pem' }) as string }, clock)
  const permit = (): Promise<string> => permitImage(store.registry, key, { app: 'refunds', environment: 'production', image, record: 'R-1042', approvedBy: 'sofia-marques' })
  await assert.rejects(permit(), /GitHub has not told us the time yet/)
  clock.hear(new Date(THEIRS).toUTCString())
  for (const [minutes, says] of [[2, /2 minutes ahead of GitHub's/], [-2, /2 minutes behind GitHub's/], [90, /90 minutes ahead/]] as const) { ours = THEIRS + minutes * MINUTE; await assert.rejects(permit(), says) }
  assert.equal(signed, 0, 'the key was never asked')
  ours = THEIRS + 90_000
  assert.match(await permit(), /^sha256:/)
  assert.equal(signed, 1)
})

test('Our clock is moved while GitHub is silent: we notice it all the same', () => {
  let ours = THEIRS, steady = 5000
  const clock = new Clock(() => ours, () => steady)
  clock.hear(new Date(THEIRS).toUTCString())
  ours += 3 * 60 * MINUTE; steady += 3 * 60 * MINUTE
  assert.equal(clock.wrong(), undefined, 'three hours later on both')
  ours -= 24 * 60 * MINUTE
  assert.match(clock.wrong()!, /1440 minutes behind/)
  clock.hear('no time at all'); clock.hear(null)
  assert.match(clock.wrong()!, /1440 minutes behind/, 'an answer without a time changes nothing')
})

test('Each answer of GitHub brings the time, and a wrong clock is seen from outside', async t => {
  const s = await begin(t), health = async (): Promise<any> => (await fetch(`${s.at}/health`)).json()
  await s.approval.round()
  assert.ok(Math.abs(s.approval.github.clock.apart()!) < 5000)
  assert.equal((await health()).ok, true)
  s.approval.github.clock.hear(new Date(Date.now() + 10 * MINUTE).toUTCString())
  assert.equal((await health()).ok, false)
})

test('An answer out of GitHub\'s cache tells an old time: our clock is right, and nobody is stopped', () => {
  let now = 0
  const clock = new Clock(() => THEIRS + now, () => 5000 + now), hear = (late: number): void => clock.hear(new Date(THEIRS + now - late).toUTCString())
  hear(0); now += 1000; hear(167_000)
  assert.equal(clock.wrong(), undefined, 'as seen on 25 December, 04:42')
  for (let minute = 0; minute < 60; minute++) { now += MINUTE; hear(minute % 5 ? 167_000 : 0); assert.equal(clock.wrong(), undefined, `minute ${minute}`) }
  hear(-10 * MINUTE)
  assert.match(clock.wrong()!, /10 minutes behind/, 'a time that is too new stops us')
  for (let minute = 0; minute < 25; minute++) { now += MINUTE; hear(0) }
  assert.equal(clock.wrong(), undefined, 'and it is forgotten')
})
