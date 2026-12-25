import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { Passkeys, Refused } from '../passkeys.ts'
import { StandInKey } from '../stand-in-key.ts'

const address = 'http://approve.pavedroads.localhost:7080'
const folder = mkdtempSync(join(tmpdir(), 'approval-'))
let made = 0
after(() => rmSync(folder, { recursive: true }))
const fresh = () => new Passkeys(join(folder, `keys-${++made}.db`), address)
const what = 'payouts 42 at 0a1b2c to production, ordinary size'

async function ready() {
  const passkeys = fresh(), sofia = new StandInKey('seed', 'sofia-marques', address), amara = new StandInKey('seed', 'amara-mensah', address)
  const id = await passkeys.addKey('sofia-marques', sofia.register(await passkeys.askKey('sofia-marques')), true)
  return { passkeys, sofia, amara, id }
}

test('a new key waits until somebody else has said yes to exactly this key', async () => {
  const { passkeys, id } = await ready()
  await assert.rejects(passkeys.askYes('sofia-marques', what), /Your passkey waits until somebody has confirmed it/)
  assert.throws(() => passkeys.confirm(id, { account: 'amara-mensah', what: 'something else' }), Refused)
  passkeys.confirm(id, { account: 'amara-mensah', what: passkeys.confirmText(id) })
  assert.equal(passkeys.keysOf('sofia-marques').length, 1)
  assert.throws(() => passkeys.confirmText(id), /No passkey waits/)
})

test('one yes, for one request, once', async () => {
  const { passkeys, sofia, id } = await ready()
  passkeys.confirm(id, { account: 'amara-mensah', what: passkeys.confirmText(id) })
  const options = await passkeys.askYes('sofia-marques', what)
  assert.equal(options.userVerification, 'required')
  const yes = await passkeys.yes('sofia-marques', sofia.answer(options))
  assert.equal(yes.what, what)
  assert.equal(yes.standIn, true)
  const asked = JSON.parse(Buffer.from(yes.proof.clientDataJSON, 'base64url').toString()).challenge
  assert.equal(asked, createHash('sha256').update(Buffer.from(yes.proof.nonce, 'base64url')).update(what).digest('base64url'), 'the record proves what was agreed')
  await assert.rejects(passkeys.yes('sofia-marques', sofia.answer(options)), /answered already/)
})

test('a yes needs a finger, a face or a PIN: a key that somebody only touched is refused', async () => {
  const { passkeys, sofia, id } = await ready()
  passkeys.confirm(id, { account: 'amara-mensah', what: passkeys.confirmText(id) })
  const checked = 0b100, answer: any = sofia.answer(await passkeys.askYes('sofia-marques', what)), said = Buffer.from(answer.response.authenticatorData, 'base64url')
  assert.equal(said[32]! & checked, checked, 'the key says that it looked who is there')
  await assert.rejects(passkeys.yes('sofia-marques', sofia.answer(await passkeys.askYes('sofia-marques', what), { checked: false })), Refused)
})

test('somebody else, another address or two minutes later: no', async t => {
  const { passkeys, sofia, amara, id } = await ready()
  passkeys.confirm(id, { account: 'amara-mensah', what: passkeys.confirmText(id) })
  const first = await passkeys.askYes('sofia-marques', what)
  await assert.rejects(passkeys.yes('amara-mensah', amara.answer(first)), /answered already/)
  await assert.rejects(passkeys.yes('sofia-marques', amara.answer(first)), /does not count here/)
  const elsewhere = new StandInKey('seed', 'sofia-marques', 'http://refunds.development.pavedroads.localhost:7080')
  await assert.rejects(passkeys.yes('sofia-marques', elsewhere.answer(await passkeys.askYes('sofia-marques', what))), /did not fit/)
  const late = await passkeys.askYes('sofia-marques', what)
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 121_000 })
  await assert.rejects(passkeys.yes('sofia-marques', sofia.answer(late)), /two minutes/)
})

test('put out: no key and no open question is left', async () => {
  const { passkeys, sofia, id } = await ready()
  passkeys.confirm(id, { account: 'amara-mensah', what: passkeys.confirmText(id) })
  const options = await passkeys.askYes('sofia-marques', what)
  passkeys.out('sofia-marques')
  await assert.rejects(passkeys.yes('sofia-marques', sofia.answer(options)), Refused)
  assert.deepEqual(passkeys.keysOf('sofia-marques', true), [])
})
