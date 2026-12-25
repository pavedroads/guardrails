import assert from 'node:assert/strict'
import { generateKeyPairSync, sign as ecdsa, verify } from 'node:crypto'
import { describe, test } from 'node:test'
import type { Pave } from '../calls.ts'
import { production, readPermits } from '../production.ts'
import { pae } from '../statement.ts'
import { ADDRESS, PAVE, begin, cell, played, withKeys } from './begin.ts'
import { fakeRegistry } from './fake-registry.ts'
import { REPOSITORIES, workFiles } from './people.ts'

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), pem = publicKey.export({ type: 'spki', format: 'pem' }) as string
const key = { sign: async (bytes: Buffer) => ecdsa('sha256', bytes, privateKey), publicKey: async () => pem }
const SEALED = `sha256:${'8c1f03a97be24d56'.padEnd(64, '0')}`
const asks = {
  secret: { record: 'R-1107', kind: 'secret', app: 'refunds', team: 'checkout', person: 'leila-haddad', text: 'Leila Haddad sets CARD_PROCESSOR_KEY of refunds/sender in production', environment: 'production', secret: 'sender/CARD_PROCESSOR_KEY', sealed: SEALED },
  run: { record: 'R-1103', kind: 'run', app: 'refunds', person: 'owen-price', text: 'Owen Price asks for one more run of refunds/night: The bank asked for it again', environment: 'production' },
  goOn: { record: 'R-1077', kind: 'go-on', app: 'refunds', person: 'leila-haddad', text: 'Leila Haddad asks that the release goes on' },
  retire: { record: 'R-1110', kind: 'retire', app: 'refunds', person: 'leila-haddad', text: 'Leila Haddad asks to end refunds' },
  look: { record: 'R-1094', kind: 'look', app: 'refunds', person: 'owen-price', text: 'Owen Price asks to look into refunds', environment: 'production', minutes: 60 },
}
async function pave(t: any, list: unknown[], org = played()) {
  const store = await fakeRegistry(true), answers: any[] = []
  t.after(() => store.close())
  const it = { list, silent: false, answers, records: [{ record: 'R-1077', asked: { person: 'leila-haddad', at: '2026-12-25T10:00:00Z' } }] as unknown[] }
  const fake: Pave = {
    async call(method, path, body) {
      if (it.silent) throw new Error('nobody there')
      if (path === '/v1/approval/asks') return Response.json(it.list)
      if (path.startsWith('/v1/approval/records')) return Response.json(it.records)
      if (method === 'POST' && path === '/v1/approval/answers') { answers.push(body); return Response.json({}) }
      return new Response('', { status: 404 })
    },
    order: async () => 'a paper', hurry: async () => 'a paper',
  }
  const tool = store.image('pavedroads/look', { layers: ['look'] })
  const s = await begin(t, org, { pave: fake, production: (github, a) => production({ github, keep: a.keep, address: ADDRESS, store: store.registry, key, check: async () => { throw new Error('nothing to check') }, organisation: 'pavedroads', app: 6385411, lookTool: tool }) })
  await s.approval.round()
  return { ...s, it, store, tool, state: (record: string) => s.approval.desk.open.get(record)?.title }
}

/** What Pave opens when an app has ended: its files go, and its line in org says since when. */
async function ending(t: any, app: string, more: { agreed?: boolean, files?: Record<string, string | undefined>, line?: string, record?: string } = {}) {
  const s = await pave(t, [asks.retire]), record = more.record ?? 'R-1110', line = `${app}: checkout\n`, list = REPOSITORIES.includes(line) ? REPOSITORIES : REPOSITORIES + line
  s.github.push('org', 'main', PAVE, { 'repositories.yaml': list })
  s.github.push('deployments', 'main', PAVE, Object.fromEntries(['development', 'staging', 'production'].map(e => [`apps/${app}/${e}.yaml`, cell(e, { app })])))
  s.approval.around.forget()
  if (more.agreed !== false) await (await s.visitor('sofia-marques')).yes('R-1110', s.key('sofia-marques'))
  s.it.list = []
  const open = (repository: string, files: Record<string, string | undefined>): string => { const head = s.github.push(repository, `pave/${record}`, PAVE, files); s.github.green(repository, head, 'repository'); s.github.pull(repository, `pave/${record}`, PAVE, { body: `The app is over.\n\nRun record: ${record}` }); return head }
  const files = open('deployments', more.files ?? { [`apps/${app}/development.yaml`]: undefined, [`apps/${app}/staging.yaml`]: undefined, [`apps/${app}/production.yaml`]: undefined })
  const lines = open('org', { 'repositories.yaml': list.replace(line, more.line ?? `${app}: {team: checkout, retired: 2027-03-01}\n`) })
  await s.approval.round()
  const says = (repository: string, head: string): string => { const c = s.github.check(repository, head); return `${c.conclusion ?? 'waits'}: ${c.output.title}` }
  return { ...s, files: says('deployments', files), line: says('org', lines) }
}

describe('The end of an app is asked once', () => {
  test('after that yes, its files go and its line changes without another', async t => {
    const s = await ending(t, 'refunds')
    assert.deepEqual([s.files, s.line], Array(2).fill('success: Pave asked for it. Its end was agreed to already. No yes is needed.'))
  })
  test('an app for practice ends when Pave says so', async t => {
    const s = await ending(t, 'practice-tea', { agreed: false, record: 'R-1200' })
    assert.deepEqual([s.files, s.line].map(x => x.split(':')[0]), ['neutral', 'neutral'])
  })
  const OTHER: [string, Parameters<typeof ending>[1], Parameters<typeof ending>[2]][] = [
    ['nobody has agreed yet', 'refunds', { agreed: false }], ['the yes was for another record', 'refunds', { record: 'R-1111' }], ['the yes was for another app', 'payments', {}],
  ]
  for (const [what, app, more] of OTHER) test(`it is asked: ${what}`, async t => {
    const s = await ending(t, app, more)
    assert.match(`${s.files} ${s.line}`, /^waits: .* waits: /)
  })
  test('nothing else comes in with it', async t => {
    const some = await ending(t, 'refunds', { files: { 'apps/refunds/staging.yaml': undefined }, line: 'refunds: {team: settlement, retired: 2027-03-01}\n' })
    assert.match(some.line, /^waits: /, 'another team is another question')
    const beside = await ending(t, 'refunds', { files: { 'apps/refunds/staging.yaml': undefined, 'apps/refunds/production.yaml': undefined, 'apps/payments/production.yaml': cell('production', { app: 'payments' }) }, line: '' })
    assert.match(beside.files, /^waits: It changes 3 files at once\./)
    assert.match(beside.line, /^waits: /, 'a line that goes away is no end')
  })
})

describe('A partner and an exception, from the pull request to the answer', () => {
  const FILES = {
    'P-1001': ['partners/identity-check.yaml', 'apiVersion: pavedroads.dev/v1\nkind: Partner\nname: identity-check\nowner: security\naddresses: {production: [api.identity.example]}\nopenTo: {merchant-app: {sends: [name], ends: 2027-12-24, record: P-1001}}\n'],
    'E-1002': ['exceptions/refunds-img-02.yaml', 'apiVersion: pavedroads.dev/v1\nkind: Exception\nname: refunds-img-02\nrule: img-02\napp: refunds\nreason: The new base comes on Monday\nends: 2027-01-04\nrecord: E-1002\n'],
  } as const
  for (const [record, [path, text]] of Object.entries(FILES)) {
    const asked = async (t: any, records: unknown[] = [{ record, asked: { person: 'daniel-cho', at: '2026-12-25T10:00:00Z' } }]) => {
      const s = await pave(t, [], workFiles() as any)
      await withKeys(s, 'amara-mensah', 'daniel-cho', 'elin-berg', 'sofia-marques')
      s.it.records = records
      const head = s.github.push('guardrails', `pave/${record}`, PAVE, { [path]: text })
      s.github.green('guardrails', head, 'tool')
      s.github.pull('guardrails', `pave/${record}`, PAVE, { body: `Run record: R-1\nThis line is a reason that somebody wrote.\n\nRun record: ${record}` })
      await s.approval.letters(); await s.approval.round()
      return { ...s, head }
    }
    test(`${record}: the page has this address, whoever asked can't agree, and Pave hears the yes`, async t => {
      const s = await asked(t), amara = await s.visitor('amara-mensah')
      assert.equal((await amara.ask('GET', `/requests/${record}`)).status, 200)
      await assert.rejects((await s.visitor('daniel-cho')).yes(record, s.key('daniel-cho')), /^Error: No\. You wrote it\. Amara can read it\./)
      await amara.yes(record, s.key('amara-mensah'))
      assert.equal(s.github.check('guardrails', s.head).conclusion, 'success')
      await s.approval.letters()
      assert.deepEqual(s.it.answers.map(a => [a.record, a.answer, a.by[0]]), [[record, 'yes', 'amara-mensah']])
    })
    test(`${record}: Pave hears the no, and why`, async t => {
      const s = await asked(t)
      await (await s.visitor('amara-mensah')).no(record, 'We have one like it')
      await s.approval.letters()
      assert.deepEqual(s.it.answers.map(a => [a.record, a.answer, a.reason]), [[record, 'no', 'We have one like it']])
    })
    test(`${record}: as long as nobody knows who asked, nobody agrees`, async t => {
      const s = await asked(t, [])
      assert.match(s.github.check('guardrails', s.head).output.title, /^Pave has not told us yet who asked for it/)
      assert.equal(s.github.check('guardrails', s.head).status, 'in_progress')
    })
  }
})

describe('Asks that are no pull request', () => {
  test('a production secret: another one compares the letters, and the permit goes to Pave', async t => {
    const s = await pave(t, [asks.secret])
    assert.equal(s.state('R-1107'), 'Leila asked for it. Sofia, Yuki, Owen, Marta, Ravi or Chloe can say yes.')
    await assert.rejects((await s.visitor('leila-haddad')).yes('R-1107', s.key('leila-haddad')), /No\. You asked for it\. Sofia, Yuki, Owen, Marta, Ravi or Chloe can say yes\./)
    const owen = await s.visitor('owen-price'), page = await owen.page('R-1107')
    assert.match(page.text, /<h1>Set a secret of refunds in production<\/h1>/)
    assert.match(page.text, /First 16 letters<\/dt><dd>8c1f03a97be24d56</)
    await owen.yes('R-1107', s.key('owen-price'))
    await s.approval.letters()
    const [answer] = s.it.answers, { dsseEnvelope: e } = answer.permit, payload = Buffer.from(e.payload, 'base64'), said = JSON.parse(payload.toString())
    assert.deepEqual([answer.record, answer.answer, answer.by, answer.note], ['R-1107', 'yes', ['owen-price'], 'rehearsal'])
    assert.ok(verify('sha256', pae(e.payloadType, payload), pem, Buffer.from(e.signatures[0].sig, 'base64')))
    assert.deepEqual([said.subject[0].digest.sha256, said.predicate.secret, said.predicate.approvedBy, Date.parse(said.predicate.end) - Date.parse(said.predicate.timestamp)], [SEALED.slice(7), 'sender/CARD_PROCESSOR_KEY', 'owen-price', 600_000])
  })
  test('another sealed value after the yes is asked again', async t => {
    const s = await pave(t, [asks.run])
    const leila = await s.visitor('leila-haddad'), before = await leila.page('R-1103')
    s.it.list = [{ ...asks.run, text: 'Owen Price asks for ten more runs' }]
    await s.approval.round()
    assert.equal((await leila.ask('POST', '/requests/R-1103/ask', { digest: before.digest })).status, 409)
  })
  test('an extra run, a "go on" and the end of an app', async t => {
    const s = await pave(t, [asks.run, asks.goOn, asks.retire])
    assert.equal(s.state('R-1077'), 'Leila asked for it. Sofia and Yuki are asked.')
    await assert.rejects((await s.visitor('leila-haddad')).yes('R-1077', s.key('leila-haddad')), /You are an engineer/)
    await assert.rejects((await s.visitor('owen-price')).yes('R-1110', s.key('owen-price')), /^Error: No\./)
    for (const [record, who] of [['R-1103', 'chloe-dubois'], ['R-1077', 'yuki-tanaka'], ['R-1110', 'sofia-marques']] as const) await (await s.visitor(who)).yes(record, s.key(who))
    await s.approval.letters()
    assert.deepEqual(s.it.answers.map(a => [a.record, a.answer, a.by[0]]), [['R-1103', 'yes', 'chloe-dubois'], ['R-1077', 'yes', 'yuki-tanaka'], ['R-1110', 'yes', 'sofia-marques']])
  })
  test('Yuki looks for stuck refunds: the permit lies beside the tool, for its minutes, and Pave gets a copy', async t => {
    const s = await pave(t, [asks.look]), page = await (await s.visitor('sofia-marques')).page('R-1094')
    assert.match(page.text, /How long<\/dt><dd>60 minutes from the yes on/); assert.match(page.text, /No shell, and no way into the database, so its password stays as it is/)
    await assert.rejects((await s.visitor('owen-price')).yes('R-1094', s.key('owen-price')), /No\. You asked for it/)
    assert.equal((await readPermits(s.store.registry, key, 'pavedroads/look', s.tool)).length, 0)
    await (await s.visitor('sofia-marques')).yes('R-1094', s.key('sofia-marques'))
    const [permit] = await readPermits(s.store.registry, key, 'pavedroads/look', s.tool)
    assert.deepEqual([permit.app, permit.environment, permit.person, permit.approvedBy, Date.parse(permit.end) - Date.parse(permit.timestamp)], ['refunds', 'production', 'owen-price', 'sofia-marques', 3_600_000])
    await s.approval.letters()
    const [answer] = s.it.answers, { dsseEnvelope: e } = answer.permit, payload = Buffer.from(e.payload, 'base64')
    assert.deepEqual([answer.record, answer.answer, answer.by], ['R-1094', 'yes', ['sofia-marques']])
    assert.ok(verify('sha256', pae(e.payloadType, payload), pem, Buffer.from(e.signatures[0].sig, 'base64')))
    assert.deepEqual(JSON.parse(payload.toString()).predicate, permit)
  })
  test('in staging a look needs nobody else, and its permit opens staging only', async t => {
    const s = await pave(t, [{ ...asks.look, environment: 'staging' }])
    await s.approval.letters()
    const [permit] = await readPermits(s.store.registry, key, 'pavedroads/look', s.tool)
    assert.deepEqual([permit.environment, permit.person, permit.approvedBy], ['staging', 'owen-price', 'owen-price'])
    assert.deepEqual([s.it.answers.length, s.it.answers[0].answer, s.it.answers[0].by, typeof s.it.answers[0].permit], [1, 'yes', [], 'object'])
    await s.approval.round(); await s.approval.letters()
    assert.equal((await readPermits(s.store.registry, key, 'pavedroads/look', s.tool)).length, 1, 'one ask, one permit')
  })
  test('a no goes to Pave with its reason, and what Pave invents opens nothing', async t => {
    const s = await pave(t, [asks.retire, { ...asks.look, minutes: 600 }, { record: 'R-9', kind: 'everything', app: 'refunds', person: 'owen-price', text: '' }, { ...asks.secret, record: 'R-1108', sealed: 'sha256:short' }])
    await (await s.visitor('sofia-marques')).no('R-1110', 'We still need it')
    await s.approval.letters()
    assert.deepEqual(s.it.answers, [{ record: 'R-1110', answer: 'no', by: ['sofia-marques'], note: 'rehearsal', reason: 'We still need it' }])
    assert.equal(s.approval.desk.open.has('R-9'), false)
    assert.match(s.state('R-1094')!, /^A look ends after 60 minutes at most/)
    assert.match(s.state('R-1108')!, /not what was sealed/)
  })
  test('while Pave is silent the answer waits, and goes out once', async t => {
    const s = await pave(t, [asks.run])
    s.it.silent = true
    await (await s.visitor('chloe-dubois')).yes('R-1103', s.key('chloe-dubois'))
    await s.approval.round()
    assert.equal(s.it.answers.length, 0)
    s.it.silent = false
    await s.approval.round(); await s.approval.round()
    assert.equal(s.it.answers.length, 1)
  })
})
