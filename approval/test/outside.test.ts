import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { describe, test } from 'node:test'
import { GitHub } from '../github.ts'
import { Outside } from '../outside.ts'
import { cell } from './begin.ts'
import { FakeGitHub } from './fake-github.ts'
import { files } from './people.ts'

const arrive = ['platform', 'nonprod', 'production'].map(cluster => ({ state: 'firing', labels: { alertname: 'FiguresArrive', alarm: 'figures-arrive', cluster }, annotations: { says: '' } }))
const FAIL = { state: 'firing', labels: { alertname: 'CallsFail', alarm: 'calls-fail', app: 'refunds', component: 'refunds-api', tier: 'critical', environment: 'production', cluster: 'production' }, annotations: { says: 'refunds-api: calls fail 20 times faster than its goal allows.' } }

/** Everything stands and answers. A test then breaks one thing. */
async function begin(t: any, org: Record<string, string> = {}) {
  const github = await new FakeGitHub().start(t), said: string[] = [], down = new Set<string>()
  let now = new Date('2026-12-28T10:00:00Z')                                              // a Monday, with Yuki on call
  const it = { alerts: [...arrive] as any[], late: '', past: [] as { repository: string, commit: string }[] }
  for (const name of ['clusters', 'guardrails', 'refunds', 'org', 'porthos']) github.repo(name)
  github.push('org', 'main', 'x', Object.fromEntries(files(org)))
  github.repo('deployments', { 'apps/refunds/production.yaml': cell('production', { components: '{api: {type: api 3.1.0, openTo: {public: [read]}}}' }), 'apps/payouts/production.yaml': cell('production', { app: 'payouts' }) })
  const run = (repository: string, file: string, more = {}) => github.repos.get(repository)!.runs.unshift({ path: `.github/workflows/${file}`, event: 'repository_dispatch', status: 'completed', conclusion: 'success', updated_at: now.toISOString(), ...more })
  run('org', 'people.yml'); run('org', 'settings.yml'); run('porthos', 'look.yml')
  const server = createServer((q, a) => {
    const [, name = '', rest = ''] = /^\/([^/]+)(.*)$/.exec(q.url!) ?? []
    if (down.has(name)) return a.writeHead(502).end()
    if (rest === '/api/v1/alerts') return a.end(JSON.stringify({ status: 'success', data: { alerts: it.alerts } }))
    if (rest === '/v1/heartbeat') return a.end(JSON.stringify({ api: now.toISOString(), clock: it.late || now.toISOString() }))
    a.end('{"ok":true}')
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  t.after(() => { server.close(); server.closeAllConnections() })
  const at = (name: string): string => `http://127.0.0.1:${(server.address() as any).port}/${name}`
  const make = () => new Outside(':memory:', {
    github: new GitHub({ address: github.address, organisation: 'pavedroads', jwt: async () => 'test' }), now: () => now, past: () => it.past, log: line => said.push(line),
    look: { site: 'https://pavedroads.dev', approve: 'http://approve', mine: at('mine'), store: at('store'), clusters: ['platform', 'nonprod', 'production'], at, timed: [{ repository: 'org', file: 'people.yml', hours: 1 }, { repository: 'org', file: 'settings.yml', hours: 1 }, { repository: 'porthos', file: 'look.yml', hours: 24 }] },
  })
  let outside = make()
  const minutes = async (n: number): Promise<string[]> => { let keys: string[] = []; for (let i = 0; i < n; i++) { now = new Date(now.getTime() + 60_000); keys = (await outside.run()).map(x => x.key) } return keys }
  return { github, it, down, said, minutes, run, issues: (name: string) => github.repos.get(name)!.issues, at: (time: string) => { now = new Date(time) }, forget: () => { outside = make() } }
}

describe('The check from outside', () => {
  test('all is well: no word, and only the pages of apps that are open to the public are asked', async t => {
    const s = await begin(t)
    assert.deepEqual(await s.minutes(3), [])
    assert.deepEqual([...s.github.repos.values()].flatMap(r => r.issues), [])
    assert.deepEqual(s.said, [])
  })
  test('an alarm of an app is one issue in its repository, with a page and a person', async t => {
    const s = await begin(t)
    s.it.alerts.push(FAIL)
    await s.minutes(3)
    const [issue, ...more] = s.issues('refunds')
    assert.equal(more.length, 0)
    assert.equal(issue.title, 'Alarm: refunds-api: calls fail 20 times faster than its goal allows')
    assert.deepEqual(issue.labels, [{ name: 'alarm' }])
    assert.match(issue.body, /On call: Yuki Tanaka, then Mateo Ruiz\./)
    assert.match(issue.body, /https:\/\/pavedroads\.dev\/alarms\/calls-fail\//)
    assert.doesNotMatch(issue.body, /@/, 'an invented person gets no at sign')
    assert.deepEqual(issue.assignees, [])
  })
  test('a real account on call gets the at sign and the issue', async t => {
    const s = await begin(t, { 'rota.yaml': '2026-12-28: {first: an-owner, second: elin-berg}\n' })
    s.it.alerts.push(FAIL)
    await s.minutes(1)
    assert.match(s.issues('refunds')[0].body, /On call: @an-owner, then Elin Berg/)
    assert.deepEqual(s.issues('refunds')[0].assignees, ['an-owner'])
  })
  test('one that a person closed opens again while the trouble goes on', async t => {
    const s = await begin(t)
    s.it.alerts.push(FAIL)
    await s.minutes(2)
    s.issues('refunds')[0].state = 'closed'
    await s.minutes(1)
    assert.equal(s.issues('refunds')[0].state, 'open')
    assert.match(s.issues('refunds')[0].said[0], /^It goes on at /)
    s.it.alerts.pop()
    await s.minutes(8)
    assert.equal(s.issues('refunds')[0].state, 'open', 'a person closes it')
    assert.match(s.issues('refunds')[0].said[1], /^It has been over since 10:03 UTC/)
    assert.equal(s.issues('refunds')[0].said.length, 2)
  })
  test('after this machine forgot everything there is still one issue, and one of somebody else is none', async t => {
    const s = await begin(t)
    s.it.alerts.push(FAIL)
    await s.minutes(1)
    s.forget()
    await s.minutes(1)
    assert.equal(s.issues('refunds').length, 1)
    s.issues('refunds')[0].user.login = 'somebody'
    s.forget()
    await s.minutes(1)
    assert.equal(s.issues('refunds').length, 2)
  })
  test('figures that stop, a monitoring that is silent, and a Pave that stands still', async t => {
    const s = await begin(t)
    s.it.alerts = arrive.slice(0, 2)
    s.it.late = '2026-12-28T09:50:00Z'
    assert.deepEqual(await s.minutes(2), ['no-figures production', 'pave-is-silent'])
    s.down.add('metrics'); s.down.add('api')
    assert.deepEqual((await s.minutes(2)).sort(), ["page-does-not-open Pave's API", 'no-figures the monitoring', 'pave-is-silent'].sort())
    assert.match(s.issues('clusters').find(i => /Pave/.test(i.title)).body, /alarms\/pave-is-silent/)
  })
  test('a page that does not open is an alarm the second time', async t => {
    const s = await begin(t)
    s.down.add('refunds.production')
    assert.deepEqual(await s.minutes(1), [])
    assert.deepEqual(await s.minutes(1), ['page-does-not-open refunds in production'])
    assert.equal(s.issues('refunds')[0].title, 'Alarm: Seen from outside, refunds in production does not open: it answers 502')
  })
  test('a timed run that failed, one that never came, and one that is too old', async t => {
    const s = await begin(t)
    s.run('org', 'people.yml', { conclusion: 'failure' })
    s.github.repos.get('porthos')!.runs.length = 0
    s.run('org', 'settings.yml', { updated_at: '2026-12-28T06:00:00Z' }); s.github.repos.get('org')!.runs.splice(2)
    assert.deepEqual(await s.minutes(1), ['timed-run-missing org people.yml', 'timed-run-missing org settings.yml', 'timed-run-missing porthos look.yml'])
  })
  test('at night only a critical alarm opens an issue. The others wait for the morning', async t => {
    const s = await begin(t)
    s.at('2026-12-29T02:00:00Z')
    s.it.alerts.push(FAIL, { ...FAIL, labels: { ...FAIL.labels, app: undefined, component: undefined, part: 'pave/pave-api', alarm: 'no-copy-ready', tier: 'standard' } })
    await s.minutes(1)
    assert.deepEqual([s.issues('refunds').length, s.issues('clusters').length], [1, 0])
    s.at('2026-12-29T08:00:00Z')
    await s.minutes(1)
    assert.equal(s.issues('clusters').length, 1)
  })
  test('an alarm for Security says in public only where to look', async t => {
    const s = await begin(t)
    s.it.past = [{ repository: 'org', commit: 'abcdef0123' }]
    await s.minutes(1)
    const [issue] = s.issues('org')
    assert.equal(issue.title, 'Alarm: something for Security')
    assert.doesNotMatch(JSON.stringify(issue), /abcdef|came past/)
    assert.match(issue.body, /For Security: Amara Mensah or Daniel Cho\./)
  })
})
