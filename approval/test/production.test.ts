import assert from 'node:assert/strict'
import { generateKeyPairSync, sign as ecdsa } from 'node:crypto'
import { describe, test } from 'node:test'
import { production, readPermits } from '../production.ts'
import { BUILD_RECORD, type Checker, NoProof, PARTS_LIST, READY, workflow } from '../proofs.ts'
import { attach } from '../statement.ts'
import { ADDRESS, PAVE, begin, cell, played } from './begin.ts'
import { fakeRegistry } from './fake-registry.ts'
import { teamText } from './people.ts'

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const key = { sign: async (bytes: Buffer) => ecdsa('sha256', bytes, privateKey), publicKey: async () => publicKey.export({ type: 'spki', format: 'pem' }) as string }
const NOW = new Date('2026-12-25T14:00:00Z'), minutesAgo = (n: number): Date => new Date(NOW.getTime() - n * 60_000)
const APP = workflow('workflows', 'app.yml', 'v1.0.0'), LOOK = workflow('porthos', 'look.yml', 'main')
// Plays `gh attestation verify`: a statement here says itself who signed it.
const check: Checker = async (image, bundles, wanted) => {
  const good = (bundles as any[]).find(b => b.type === wanted.type && wanted.signers.includes(b.signer) && b.repository === wanted.repository && (b.branch ?? 'main') === wanted.branch && b.image === image.digest)
  if (!good) throw new NoProof(`There is no ${wanted.type === BUILD_RECORD ? 'build record' : 'proof'} that counts for this image`)
  return { predicate: good.predicate, signer: good.signer, repository: good.repository, commit: good.commit, branch: 'main', run: '', trigger: 'push', at: '' }
}

/** refunds v1.0.0 runs in production. v1.1.0 was read by Sofia, and has been in staging for 50 minutes. */
async function release(t: any, change: { image?: string, staging?: number, ready?: Date | null, built?: string | null, branch?: string, unread?: boolean, app?: string, team?: string } = {}) {
  const store = await fakeRegistry(true), app = change.app ?? 'refunds', team = change.team ?? 'checkout', repo = `pavedroads/${app}`
  t.after(() => store.close())
  const s = await begin(t, played({ 'repositories.yaml': `${[...new Set(['refunds', app])].map(a => `${a}: ${a === app ? team : 'checkout'}\n`).join('')}deployments: platform\n` }), { production: (github, a) => production({ github, keep: a.keep, address: ADDRESS, store: store.registry, key, check, organisation: 'pavedroads', app: 6385411, now: () => NOW }) })
  s.github.repo(app); s.github.repo('porthos'); s.github.repo('porthos-results').private = true
  const image = (name: string, commit: string, signer: string | null = APP): Promise<string> => (async () => {
    const digest = store.image(repo, { layers: [name] })
    if (signer) for (const type of [BUILD_RECORD, PARTS_LIST]) await attach(store.registry, repo, digest, type, Buffer.from(JSON.stringify({ type, signer, repository: app, branch: name === 'two' ? change.branch : 'main', commit, image: digest, predicate: { packages: [{ SPDXID: 'SPDXRef-Base', checksums: [{ algorithm: 'SHA256', checksumValue: 'b'.repeat(64) }] }] } })))
    return digest
  })()
  const first = s.github.repos.get(app)!.branches.main!
  s.github.repos.get(app)!.branches['v1.0.0'] = first
  const one = await image('one', first), text = (environment: string, version: string, digest: string, record: string, more = {}): string => cell(environment, { app, owner: team, version, image: `"${digest}"`, record, ...more })
  s.github.push('deployments', 'main', PAVE, { [`apps/${app}/production.yaml`]: text('production', 'v1.0.0', one, 'R-1000') }, minutesAgo(9000))
  const work = s.change('an-owner', 'work', { 'src/server.ts': 'better\n' }, app)
  await s.approval.round()
  if (!change.unread && !app.startsWith('practice-')) await (await s.visitor('sofia-marques')).yes(`${app}/${work.number}`, s.key('sofia-marques'))
  const commit = s.github.merge(app, work.number), two = await image('two', commit, change.built === undefined ? APP : change.built)
  if (change.staging !== 0) s.github.push('deployments', 'main', PAVE, { [`apps/${app}/staging.yaml`]: text('staging', 'v1.1.0', two, 'R-1076') }, minutesAgo(change.staging ?? 50))
  if (change.ready !== null) s.github.repos.get('porthos')!.proofs[two] = [{ type: READY, signer: LOOK, repository: 'porthos', image: two, predicate: { image: two, looked: new Date((change.ready ?? minutesAgo(-2800)).getTime() - 48 * 3_600_000).toISOString(), until: (change.ready ?? minutesAgo(-2800)).toISOString(), exceptions: [] } }]
  const put = (file: string, record = 'R-1077', branch = `pave/${record}`) => {
    const head = s.github.push('deployments', branch, PAVE, { [`apps/${app}/production.yaml`]: file })
    s.github.green('deployments', head, 'repository')
    return { head, id: `deployments/${s.github.pull('deployments', branch, PAVE, { body: `Asked by: leila-haddad\n\nRun record: ${record}` })}` }
  }
  return { ...s, store, repo, one, two, text, put, commit, check: (head: string) => { const c = s.github.check('deployments', head); return { state: c.conclusion ?? c.status, title: c.output.title.replaceAll('\\', ''), summary: c.output.summary } }, permits: (digest: string) => readPermits(store.registry, key, repo, digest) }
}

describe('Any approver of the team puts it live', () => {
  test('from the ask to the permit, in this order', async t => {
    const r = await release(t), { head, id } = r.put(r.text('production', 'v1.1.0', r.two, 'R-1077'))
    await r.approval.round()
    assert.deepEqual([r.check(head).state, r.check(head).title], ['in_progress', 'Leila asked for it. Sofia and Yuki are asked.'])
    const leila = await r.visitor('leila-haddad'), sofia = await r.visitor('sofia-marques'), page = await sofia.page('R-1077')
    await assert.rejects(leila.yes('R-1077', r.key('leila-haddad')), /No\. You are an engineer\. Sofia and Yuki are asked\./)
    assert.match(page.text, /<h1>Put refunds v1\.1\.0 live<\/h1>/)
    assert.match(page.text, /v1\.0\.0 → v1\.1\.0/)
    assert.deepEqual(await r.permits(r.two), [], 'nothing is signed before the yes')
    assert.match(await sofia.yes('R-1077', r.key('sofia-marques')), /^Yes\./)
    const [permit] = await r.permits(r.two)
    assert.deepEqual([permit.app, permit.environment, permit.image, permit.record, permit.approvedBy, permit.rehearsal, permit.cell.path], ['refunds', 'production', r.two, 'R-1077', 'sofia-marques', true, 'apps/refunds/production.yaml'])
    assert.deepEqual([r.check(head).state, r.check(head).title], ['neutral', 'Rehearsal: Leila asked for it. Sofia is an approver, and said yes.'])
    assert.deepEqual(r.approval.keep.untold().map(l => JSON.parse(l.body)), [{ record: 'R-1077', answer: 'yes', by: ['sofia-marques'], note: 'rehearsal' }])
    await r.approval.round()
    assert.equal((await r.permits(r.two)).length, 1, 'one yes, one permit')
    assert.equal(r.github.check('deployments', head).details_url, `${ADDRESS}/requests/${id}`)
  })
  const BAD: [string, Parameters<typeof release>[1], RegExp][] = [
    ['"Ready" is too old', { ready: minutesAgo(60) }, /^(Error: No\. |)Porthos said "ready" at 13:00 UTC on 23 December, and that counts for 48 hours\. Porthos has to look again/],
    ['Porthos still has time to look', { staging: 12, ready: null }, /Porthos has not looked at it yet/],
    ['no build record', { built: null }, /There is no build record that counts for this image/],
    ['built by another workflow', { built: 'https://github.com/pavedroads/refunds/.github/workflows/own.yml@refs/heads/main' }, /There is no build record that counts/],
    ['built from another branch than main', { branch: 'a-branch' }, /There is no build record that counts/],
    ['A change that nobody else has read', { unread: true }, /Nobody else has read the change [0-9a-f]{7}\. It can still be read at http:\/\/approve\.pavedroads\.localhost:7080\/requests\/refunds\/[0-9a-f]{40}/],
  ]
  for (const [what, change, says] of BAD) test(`no permit is signed: ${what}`, async t => {
    const r = await release(t, change), { head } = r.put(r.text('production', 'v1.1.0', r.two, 'R-1077'))
    await r.approval.round()
    await assert.rejects((await r.visitor('sofia-marques')).yes('R-1077', r.key('sofia-marques')), says)
    assert.equal(r.check(head).state, 'in_progress')
    assert.match(r.check(head).title, says)
    assert.deepEqual(await r.permits(r.two), [])
  })
  test('a change that nobody else has read gets its yes afterwards, and then the release goes on', async t => {
    const r = await release(t, { unread: true }), { head } = r.put(r.text('production', 'v1.1.0', r.two, 'R-1077')), id = `refunds/${r.commit}`
    await r.approval.round()
    const sofia = await r.visitor('sofia-marques')
    assert.match((await sofia.page(id)).text, /<h1>Read a change that is already in refunds<\/h1>/)
    await assert.rejects((await r.visitor('leila-haddad')).yes(id, r.key('leila-haddad')), /No\. You wrote it/)
    assert.equal(await sofia.yes(id, r.key('sofia-marques')), 'Yes. It goes on now, and you can close this page.')
    await sofia.yes('R-1077', r.key('sofia-marques'))
    assert.equal(r.check(head).state, 'neutral')
  })
  test('Porthos holds it up, and nobody can say yes over that', async t => {
    const r = await release(t), { head } = r.put(r.text('production', 'v1.1.0', r.two, 'R-1077')), issue = { state: 'open', labels: [{ name: 'holds' }], body: `Image: ${r.two}` }
    r.github.repos.get('porthos-results')!.issues.push({ number: 1, user: { login: 'somebody' }, ...issue })
    await r.approval.round()
    assert.doesNotMatch(r.check(head).title, /holds it up/, 'only Porthos itself counts')
    r.github.repos.get('porthos-results')!.issues.push({ number: 2, user: { login: 'pavedroads-porthos[bot]' }, ...issue })
    await assert.rejects((await r.visitor('sofia-marques')).yes('R-1077', r.key('sofia-marques')), /Porthos holds it up: one finding/)
  })
  const MISSING: [string, Parameters<typeof release>[1], string][] = [
    ['Porthos does not answer', { ready: null }, 'Porthos has not looked at it'],
    ['the cluster with staging is down', { staging: 0 }, 'It has not run in staging'],
    ['it is urgent', { staging: 12 }, 'It runs in staging only since 13:48 UTC on 25 December, and not for 30 minutes'],
  ]
  for (const [when, change, says] of MISSING) test(`when ${when}, somebody from Security stands in`, async t => {
    const r = await release(t, change), { head } = r.put(r.text('production', 'v1.1.0', r.two, 'R-1077'))
    await r.approval.round()
    assert.equal(r.check(head).title, `Leila asked for it. Sofia and Yuki are asked. ${says}. Amara or Daniel has to say yes too.`)
    assert.ok((await (await r.visitor('sofia-marques')).page('R-1077')).text.includes(`<b>Missing</b> ${says}. So somebody from Security has to say yes too</li>`))
    await (await r.visitor('sofia-marques')).yes('R-1077', r.key('sofia-marques'))
    assert.equal(r.check(head).state, 'in_progress')
    assert.deepEqual(await r.permits(r.two), [])
    await (await r.visitor('daniel-cho')).yes('R-1077', r.key('daniel-cho'))
    assert.equal(r.check(head).title, 'Rehearsal: Leila asked for it, Daniel said yes for Security. Sofia is an approver, and said yes.')
    assert.equal((await r.permits(r.two))[0].approvedBy, 'sofia-marques')
  })
  test('Pave says one thing and hands over another', async t => {
    const r = await release(t), strange = r.store.image(r.repo, { layers: ['strange'] })
    r.github.push('deployments', 'main', PAVE, { 'apps/refunds/staging.yaml': r.text('staging', 'v1.1.0', strange, 'R-1076') }, minutesAgo(50))
    const { head } = r.put(r.text('production', 'v1.1.0', strange, 'R-1077'))
    await r.approval.round()
    const page = await (await r.visitor('sofia-marques')).page('R-1077')
    assert.match(page.text, new RegExp(strange))
    assert.equal(r.check(head).state, 'in_progress')
    r.github.repos.get('refunds')!.branches['v1.1.0'] = r.github.repos.get('refunds')!.branches['v1.0.0']!
    r.put(r.text('production', 'v1.1.0', r.two, 'R-1078'), 'R-1078')
    await r.approval.round()
    assert.match((await (await r.visitor('sofia-marques')).page('R-1078')).text, /This image is not v1\.1\.0\. That one was made from/)
  })
  test('the store does not have it yet: the yes waits, and nothing is lost', async t => {
    const r = await release(t), gone = `sha256:${'c'.repeat(64)}`, { head } = r.put(r.text('production', 'v1.2.0', gone, 'R-1077'))
    await r.approval.round()
    assert.match(r.check(head).title, /This image is not in our store yet/)
  })
})

describe('Going back and stopping wait for nobody', () => {
  const later = async (t: any) => {
    const r = await release(t), image = (n: string) => r.store.image(r.repo, { layers: [n] })
    r.github.push('deployments', 'main', PAVE, { 'apps/refunds/production.yaml': r.text('production', 'v1.1.0', r.two, 'R-1077') }, minutesAgo(300))
    const three = image('three')
    r.github.push('deployments', 'main', PAVE, { 'apps/refunds/production.yaml': r.text('production', 'v1.2.0', three, 'R-1090') }, minutesAgo(20))
    return { ...r, three, image }
  }
  test('Back at 03:12', async t => {
    const r = await later(t), { head } = r.put(r.text('production', 'v1.1.0', r.two, 'R-1091'), 'R-1091')
    await r.approval.round()
    assert.deepEqual([r.check(head).state, r.check(head).title], ['success', 'Leila asked for it. Back to v1.1.0, which ran healthy here. No yes is needed.'])
    assert.deepEqual(await r.permits(r.two), [], 'the permit of v1.1.0 still counts, and there is no new one')
  })
  test('one that also opens a door waits', async t => {
    const r = await later(t), { head } = r.put(r.text('production', 'v1.1.0', r.two, 'R-1091', { components: '{api: {type: api 3.1.0, copies: 3, openTo: {public: [read]}}}' }), 'R-1091')
    await r.approval.round()
    assert.equal(r.check(head).state, 'in_progress')
  })
  test('one that was itself taken back waits', async t => {
    const r = await later(t)
    r.github.push('deployments', 'main', PAVE, { 'apps/refunds/production.yaml': r.text('production', 'v1.1.0', r.two, 'R-1091') }, minutesAgo(10))
    const { head } = r.put(r.text('production', 'v1.2.0', r.three, 'R-1092'), 'R-1092')
    await r.approval.round()
    assert.equal(r.check(head).state, 'in_progress')
  })
})

describe('A name with practice-', () => {
  test('passes in production once a person has said yes to this image', async t => {
    const r = await release(t, { app: 'practice-tea' }), one = r.put(r.text('production', 'v1.1.0', r.two, 'R-1077'))
    await r.approval.round()
    assert.equal(r.check(one.head).state, 'in_progress', 'a new image waits for a person')
    await (await r.visitor('sofia-marques')).yes('R-1077', r.key('sofia-marques'))
    assert.equal(r.check(one.head).state, 'neutral')
    const two = r.put(r.text('production', 'v1.1.0', r.two, 'R-1078'), 'R-1078')
    await r.approval.round()
    assert.deepEqual([r.check(two.head).state, r.check(two.head).title], ['neutral', 'Practice: Leila asked for it. This is a practice app.'])
  })
  test('the first image of the one that Platform owns gets its yes from an invented person too', async t => {
    const r = await release(t, { app: 'practice-tea', team: 'platform' }), { head } = r.put(r.text('production', 'v1.1.0', r.two, 'R-1077'))
    await r.approval.round()
    await assert.rejects((await r.visitor('priya-nair')).yes('R-1077', r.key('priya-nair')), /No\. You /)
    await (await r.visitor('tom-okafor')).yes('R-1077', r.key('tom-okafor'))
    assert.deepEqual([r.check(head).state, r.check(head).title], ['neutral', 'Rehearsal: Leila asked for it. Tom is an approver, and said yes.'])
    assert.deepEqual((await r.permits(r.two)).map(p => [p.app, p.approvedBy, p.rehearsal]), [['practice-tea', 'tom-okafor', true]])
  })
  test('a signature of somebody else beside the image is no permit', async t => {
    const r = await release(t, { app: 'practice-tea' }), other = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    const { permitImage } = await import('../permit.ts')
    await permitImage(r.store.registry, { sign: async b => ecdsa('sha256', b, other.privateKey), publicKey: async () => other.publicKey.export({ type: 'spki', format: 'pem' }) as string }, { app: 'practice-tea', environment: 'production', image: r.two, record: 'R-1', approvedBy: 'evil' })
    const { head } = r.put(r.text('production', 'v1.1.0', r.two, 'R-1077'))
    await r.approval.round()
    assert.equal(r.check(head).state, 'in_progress')
  })
})
void teamText
