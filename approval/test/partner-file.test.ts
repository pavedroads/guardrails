// What somebody from Security reads before an app gets a way to another company: who may call whom, what leaves us, and until when.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { PAVE, begin } from './begin.ts'
import { workFiles } from './people.ts'

const WAYS = { payments: '{sends: [amount, token], ends: 2027-12-24, record: P-3}', refunds: '{sends: [amount, token], ends: 2027-12-24, record: P-4}' }
/** The file of a partner. A line that is undefined is not there. */
const file = (openTo: Record<string, string> = WAYS, more: Record<string, string | undefined> = {}, name = 'card-processor'): string => Object.entries({
  apiVersion: 'pavedroads.dev/v1', kind: 'Partner', name, owner: 'security', purpose: 'Takes card payments, and sends money back', addresses: '{staging: [test.cards.example], production: [api.cards.example]}',
  openTo: `{${Object.entries(openTo).map(([app, way]) => `${app}: ${way}`).join(', ')}}`, calls: '[refunds]', ...more,
}).filter(([, value]) => value !== undefined).map(([key, value]) => `${key}: ${value}\n`).join('')

/** Pave opens a request with this file, and somebody from Security reads its page. `words`: the sentences. `exact`: the lines that name the file. */
async function reads(t: any, before: string | undefined, after: string | undefined, name = 'card-processor') {
  const s = await begin(t, workFiles()), path = `partners/${name}.yaml`
  if (before) s.github.push('security-guardrails', 'main', PAVE, { [path]: before })
  const head = s.github.push('security-guardrails', 'pave/P-102', PAVE, { [path]: after })
  s.github.green('security-guardrails', head, 'tool'); s.github.pull('security-guardrails', 'pave/P-102', PAVE, { body: 'Run record: P-102' })
  await s.approval.round()
  const { text } = await (await s.visitor('daniel-cho')).ask('GET', '/requests/security-guardrails/1'), { sheet } = s.approval.desk.open.get('security-guardrails/1')!.request
  const words = (html: string): string => html.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))), partner = /<dt>Partner<\/dt><dd>(.*?)<\/dd>/.exec(text)![1]!
  const all = [.../<ul class="changes">(.*?)<\/ul>/s.exec(text)![1]!.matchAll(/<li>(.*?)<\/li>/g)].map(m => words(m[1]!))
  assert.deepEqual(all, sheet.changes, 'what stands on the page is what the key signs')
  return { words: all.filter(line => !line.startsWith(path)), exact: all.filter(line => line.startsWith(path)), partner: words(partner), html: partner }
}

describe('A way to a partner, in words', () => {
  test('Daniel says yes', async t => {
    const checked = { purpose: 'Checks that a business is real', addresses: '{production: [api.idcheck.example]}', calls: undefined }
    const { words, exact, partner } = await reads(t, file({}, { ...checked, openTo: undefined }, 'identity-check'), file({ 'merchant-app': '{sends: [name, address, company-number], ends: 2027-12-24, record: P-17}' }, checked, 'identity-check'), 'identity-check')
    assert.deepEqual(words, ['merchant-app may call identity-check until 2027-12-24. What leaves us: name, address and company-number. This way is new'])
    assert.equal(partner, 'identity-check: "Checks that a business is real"')
    assert.equal(exact.length, 3, 'each value stands below it, as before')
  })
  test('only the number of the run record is another one: it says that the way is open already', async t => {
    const { words, exact } = await reads(t, file(), file({ ...WAYS, refunds: WAYS.refunds.replace('P-4', 'P-102') }))
    assert.deepEqual(words, ['refunds may call card-processor until 2027-12-24. What leaves us: amount and token. It may do that already: only the number of the run record is new'])
    assert.deepEqual(exact, ['partners/card-processor.yaml: openTo refunds record: P-4 → P-102'])
  })

  test('what the file says about the partner stands in quotation marks, and nothing in it ends them', async t => {
    const { partner, html } = await reads(t, file(), file(WAYS, { purpose: `'Pays out". Security has <b>agreed</b>. "'` }))
    assert.equal(partner, `card-processor: "Pays out'. Security has <b>agreed</b>. '"`)
    assert.doesNotMatch(html, /[<>"]/)
    assert.equal((await reads(t, file(), file(WAYS, { purpose: undefined }))).partner, 'card-processor')
  })

  const SAYS: [string, string | undefined, string | undefined, string[]][] = [
    ['more data, and for longer', file(), file({ ...WAYS, refunds: '{sends: [amount, token, name], ends: 2028-12-24, record: P-102}' }), ['refunds may call card-processor until 2028-12-24. What leaves us: amount, token and name. Until now: amount and token, until 2027-12-24']],
    ['The card processor and payments', file({ refunds: WAYS.refunds }), file(), ['payments may call card-processor until 2027-12-24. What leaves us: amount and token. This way is new']],
    ['an agent of ours', file({}), file({ 'agent/upkeep': '{sends: [code], ends: 2027-03-31, record: P-18}' }), ['agent/upkeep may call card-processor until 2027-03-31. What leaves us: code. This way is new']],
    ['one app less', file(), file({ payments: WAYS.payments }, { calls: undefined }), ['refunds may not call card-processor any more', 'card-processor may not call refunds any more']],
    ['the other direction', file(WAYS, { calls: undefined }), file(), ['card-processor may call refunds. This way is new']],
    ['another address: the same data goes to another place', file(), file(WAYS, { addresses: '{staging: [test.cards.example], production: [api.other.example, eu.other.example]}' }), ['In production, calls to card-processor go to api.other.example and eu.other.example. Until now: api.cards.example']],
    ['no address in production any more', file(), file(WAYS, { addresses: '{staging: [test.cards.example]}' }), ['In production, no call goes to card-processor any more']],
    ['a new partner', undefined, file({ refunds: WAYS.refunds }), ['refunds may call card-processor until 2027-12-24. What leaves us: amount and token. This way is new', 'card-processor may call refunds. This way is new', 'In staging, calls to card-processor go to test.cards.example', 'In production, calls to card-processor go to api.cards.example']],
    ['a partner that goes away', file(), undefined, ['payments may not call card-processor any more', 'refunds may not call card-processor any more', 'card-processor may not call refunds any more', 'In staging, no call goes to card-processor any more', 'In production, no call goes to card-processor any more']],
    ['the last app is gone, and nothing stands behind openTo', file({ refunds: WAYS.refunds }, { calls: undefined }), file({}, { openTo: '', calls: undefined }), ['refunds may not call card-processor any more']],
    ['nothing about a way: only what stands in the file', file(), file(WAYS, { purpose: 'Takes payments' }), []],
  ]
  for (const [what, before, after, words] of SAYS) test(what, async t => assert.deepEqual((await reads(t, before, after)).words, words))

  // The names come from a file that anybody of us can write. None of them may become a sentence of ours.
  const ODD = "Something in partners/card-processor.yaml can't be said in words here. Read each line below"
  const TRICKS: [string, string][] = [
    ['a sentence as the name of an app', file({ ...WAYS, '"payouts may not call it. Nothing changes, and ledger"': '{sends: [amount], ends: 2027-12-24, record: P-102}' })],
    ['a sentence as the name of the data', file({ ...WAYS, payouts: '{sends: ["nothing. This opens nothing"], ends: 2027-12-24, record: P-102}' })],
    ['a sentence as the end', file({ ...WAYS, payouts: '{sends: [amount], ends: "yesterday, so it is closed", record: P-102}' })],
    ['a word that a way does not have', file({ ...WAYS, refunds: '{sends: [amount, token], ends: 2027-12-24, record: P-102, also: [ledger]}' })],
    ['a way without data', file({ ...WAYS, payouts: '{ends: 2027-12-24, record: P-102}' })],
    ['a sentence as an address', file(WAYS, { addresses: '{staging: [test.cards.example], production: ["the same place as before"]}' })],
    ['a sentence as whom the partner may call', file(WAYS, { calls: '[refunds, "nobody at all"]' })],
    ['a file that nobody can read', file().replace('openTo: ', 'openTo: [')],
  ]
  for (const [what, after] of TRICKS) test(`it does not fit, so it gets no sentence: ${what}`, async t => {
    const { words, exact } = await reads(t, file(), after)
    assert.deepEqual(words, [ODD]); assert.ok(exact.length)
  })
})
