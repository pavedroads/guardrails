// A repository gets another name: `refunds` becomes `product-api-refunds`, and the app keeps its one name. First its line in company-org changes, and about a minute later GitHub has the new name too.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, test } from 'node:test'
import { appNamed, asWeCallThem, onGitHub, readCompany } from '../company.ts'
import { GitHub, Said } from '../github.ts'
import { Keep, kept } from '../keep.ts'
import { Visit } from '../rehearse.ts'
import { cameThrough } from '../world.ts'
import { ADDRESS, begin, played } from './begin.ts'
import { FakeGitHub } from './fake-github.ts'
import { OLDER, files } from './people.ts'

const NEW = 'product-api-refunds', BEFORE = played({ 'repositories.yaml': OLDER }), LINES = OLDER.replace('refunds: checkout', `${NEW}: {team: checkout, was: refunds}`)
type S = Awaited<ReturnType<typeof begin>>
const inOrg = (s: S, lines = LINES): void => { s.github.push('company-org', 'main', 'an-owner', { 'repositories.yaml': lines }); s.approval.around.forget() }
/** Time goes on: what we have asked GitHub a minute ago is asked again. */
const later = (t: any, seconds: number): void => { const now = Date.now.bind(Date), more = seconds * 1000; t.mock.method(Date, 'now', () => now() + more) }
/** What the check says at GitHub, whatever the repository is called there now. */
const check = (s: S, head: string): string => { const c = s.github.check(s.github.repos.has(NEW) ? NEW : 'refunds', head); return `${c.conclusion ?? c.status}: ${c.output.title}` }
const yes = async (s: S, who: string, request: string): Promise<string> => (await s.visitor(who)).yes(request, s.key(who))
const rows = (s: S, table: string): any[] => s.approval.keep.db.prepare(`SELECT * FROM ${table}`).all()
const READ = 'neutral: Rehearsal: Leila wrote it, Sofia read it.', WAITS = /^in_progress: Leila wrote it\. Sofia, Yuki, Owen, Marta, Ravi or Chloe can read it\.$/

describe('An app keeps its yeses when its repository gets another name', () => {
  test('A yes from before the new name', async t => {
    const s = await begin(t, BEFORE), one = s.change('an-owner', 'one'), two = s.change('an-owner', 'two', { 'src/server.ts': 'three\n' })
    await s.approval.round()
    s.github.repos.get('refunds')!.runs.at(-1).conclusion = 'failure'                       // so this yes is not used yet
    await yes(s, 'sofia-marques', `refunds/${one.number}`); await yes(s, 'sofia-marques', `refunds/${two.number}`)
    const before = { answers: rows(s, 'answers'), letIn: rows(s, 'let_in') }
    const same = async (when: string): Promise<void> => {
      await s.approval.round(); await s.approval.round(true); await s.approval.round()
      assert.deepEqual([check(s, one.head), check(s, two.head)], [READ, 'in_progress: Our own check is red: it failed. Leila wrote it, Sofia read it.'], when)
      assert.deepEqual({ answers: rows(s, 'answers'), letIn: rows(s, 'let_in') }, before, `${when}: nothing that somebody said is written anew`)
      assert.deepEqual([...s.approval.desk.open.keys()].sort(), ['refunds/1', 'refunds/2'], when)
      const home = (await (await s.visitor('sofia-marques')).ask('GET', '/')).text
      assert.match(home, /Nothing waits for you/, when)
    }
    await same('before')
    inOrg(s); await same('company-org says the new name, and GitHub the old one')
    s.github.rename('refunds', NEW); await same('GitHub has it too, and our list of its names is a minute old')
    later(t, 61); await same('afterwards')
    s.github.repos.get(NEW)!.runs.at(-1).conclusion = 'success'
    await s.approval.round()
    assert.equal(check(s, two.head), READ, 'a yes that nobody had used yet is used now, and nobody is asked again')
    assert.equal(s.github.check(NEW, one.head).details_url, `${ADDRESS}/requests/${NEW}/1`)
    assert.deepEqual(rows(s, 'answers').length, 2)
  })
  test('A page that was open while the name changed', async t => {
    const s = await begin(t, BEFORE), one = s.change('an-owner', 'one'), two = s.change('an-owner', 'two', { 'src/server.ts': 'three\n' }), sofia = await s.visitor('sofia-marques'), key = s.key('sofia-marques')
    await s.approval.round()
    const open = await sofia.page(`refunds/${one.number}`), other = await sofia.page(`refunds/${two.number}`), asked = JSON.parse((await sofia.ask('POST', `/requests/${open.id}/ask`, { digest: open.digest })).text)
    inOrg(s); s.github.rename('refunds', NEW); later(t, 61); await s.approval.round()
    // One page had asked for the finger already, and the other one asks only now.
    const done = await sofia.ask('POST', `/requests/${open.id}/yes`, key.answer(asked))
    assert.deepEqual([done.status, check(s, one.head)], [200, READ])
    const now = JSON.parse((await sofia.ask('POST', `/requests/${other.id}/ask`, { digest: other.digest })).text)
    assert.equal((await sofia.ask('POST', `/requests/${other.id}/yes`, key.answer(now))).status, 200)
    assert.equal(check(s, two.head), READ)
    assert.deepEqual(rows(s, 'answers').map(a => [a.request, a.digest, a.text.split('\n')[0]]), [[open.id, open.digest, 'Read a change in refunds'], [other.id, other.digest, 'Read a change in refunds']], 'what stands there is what they have read and signed')
    // Whoever opens the page now reads the name of today, and hears that they have said yes.
    const page = await sofia.page(`${NEW}/${one.number}`)
    assert.match(page.text, new RegExp(`<h1>Read a change in ${NEW}</h1>.*Sofia said yes at.*Everybody who was asked has said yes already`, 's'))
    assert.notEqual(page.digest, open.digest)
  })
  test('a text of before counts for its own commit and its own number only', async t => {
    const s = await begin(t, BEFORE), one = s.change('an-owner', 'one'), two = s.change('an-owner', 'two', { 'src/server.ts': 'three\n' }), sofia = await s.visitor('sofia-marques')
    await s.approval.round()
    const open = await sofia.page(`refunds/${one.number}`)
    inOrg(s); s.github.rename('refunds', NEW); later(t, 61)
    s.github.green(NEW, s.github.push(NEW, 'one', 'an-owner', { 'src/server.ts': 'something else\n' }), 'app')
    await s.approval.round()
    for (const id of [open.id, `refunds/${two.number}`, `${NEW}/${one.number}`]) assert.deepEqual(JSON.parse((await sofia.ask('POST', `/requests/${id}/ask`, { digest: open.digest })).text), { say: 'This has changed since you opened it. Look again.' }, id)
  })
  test('a new commit after the new name: it says what is new in the change, and the name is no news', async t => {
    const s = await begin(t, BEFORE), one = s.change('an-owner', 'one')
    await s.approval.round(); await yes(s, 'sofia-marques', 'refunds/1')
    inOrg(s); s.github.rename('refunds', NEW); later(t, 61)
    const head = s.github.push(NEW, 'one', 'an-owner', { 'app.yaml': 'name: refunds\ntier: critical\n' }); s.github.green(NEW, head, 'app')
    await s.approval.round()
    assert.match(check(s, head), /^in_progress: It has changed since Sofia said yes\. /)
    const { text } = await (await s.visitor('sofia-marques')).page(`${NEW}/1`), since = /<h2>Since your yes at.*?<\/ul>/s.exec(text)![0]
    assert.doesNotMatch(since, /Repository:|Pull request:|Read a change/, 'only what the change does')
    assert.match(since, /<li><b>New<\/b> tier: /)
    assert.match(since, new RegExp(`href="https://github.com/pavedroads/${NEW}/compare/${one.head}\\.\\.\\.${head}"`))
    assert.doesNotMatch(s.github.check(NEW, head).output.summary, /Repository: |Pull request: /)
  })
  test('one of two has said yes before the new name: only the other one is still asked', async t => {
    const s = await begin(t, BEFORE), door = 'name: refunds\ncomponents:\n  api: {type: api, openTo: {public: [read]}}\n'
    s.github.push('refunds', 'main', 'an-owner', { 'app.yaml': 'name: refunds\ncomponents:\n  api: {type: api}\n' })
    const one = s.change('an-owner', 'one', { 'app.yaml': door, 'src/server.ts': 'two\n' })
    await s.approval.round(); await yes(s, 'sofia-marques', 'refunds/1')
    const before = check(s, one.head)
    assert.match(before, /^in_progress: Leila wrote it\. Sofia read the rest\. Amara or Daniel can read the line that opens api to public/)
    inOrg(s); await s.approval.round(); assert.equal(check(s, one.head), before, 'nothing has changed since then')
    s.github.rename('refunds', NEW); later(t, 61); await s.approval.round(); assert.equal(check(s, one.head), before)
    await yes(s, 'amara-mensah', `${NEW}/1`)
    assert.match(check(s, one.head), /^neutral: Rehearsal: Leila wrote it\. /)
  })
  test('a no from before still says no', async t => {
    const s = await begin(t, BEFORE), one = s.change('an-owner', 'one')
    await s.approval.round(); await (await s.visitor('yuki-tanaka')).no('refunds/1', 'Not on a Friday')
    inOrg(s); await s.approval.round(); s.github.rename('refunds', NEW); later(t, 61); await s.approval.round()
    assert.equal(check(s, one.head), 'failure: Yuki said no: Not on a Friday')
    await assert.rejects(yes(s, 'sofia-marques', `${NEW}/1`), /Yuki said no/)
  })
  test('a second new name, and then company-org says no older one any more: every yes counts on, and each address leads on', async t => {
    const s = await begin(t, BEFORE), MIDDLE = 'app-api-refunds', sofia = await s.visitor('sofia-marques'), line = (text: string): string => OLDER.replace('refunds: checkout', text)
    s.change('an-owner', 'one'); await s.approval.round(); await yes(s, 'sofia-marques', 'refunds/1')
    inOrg(s, line(`${MIDDLE}: {team: checkout, was: refunds}`)); s.github.rename('refunds', MIDDLE); later(t, 61); await s.approval.round()
    const two = s.change('an-owner', 'two', { 'src/server.ts': 'three\n' }, MIDDLE); s.change('an-owner', 'three', { 'src/server.ts': 'four\n' }, MIDDLE); await s.approval.round()
    await yes(s, 'sofia-marques', `${MIDDLE}/2`); const open = await sofia.page(`${MIDDLE}/3`), heads = [1, 2].map(number => s.github.repos.get(MIDDLE)!.pulls[number - 1].head.sha), says = (): string[] => heads.map(head => s.github.check(s.github.repos.has(NEW) ? NEW : MIDDLE, head).output.title)
    assert.equal(two.head, heads[1])
    const before = says()
    inOrg(s, line(`${NEW}: {team: checkout, was: ${MIDDLE}}`)); await s.approval.round(); assert.deepEqual(says(), before, 'company-org says it, and GitHub does not have it yet')
    s.github.rename(MIDDLE, NEW); later(t, 61); await s.approval.round(); await s.approval.round(true); assert.deepEqual(says(), before)
    inOrg(s, line(`${NEW}: checkout`)); later(t, 61); await s.approval.round(); await s.approval.round(true); assert.deepEqual(says(), before, 'and without the older name in company-org')
    for (const name of ['refunds', MIDDLE]) assert.equal((await sofia.page(`${name}/2`)).id, `${NEW}/2`, name)
    const asked = JSON.parse((await sofia.ask('POST', `/requests/${open.id}/ask`, { digest: open.digest })).text)
    assert.equal((await sofia.ask('POST', `/requests/${open.id}/yes`, s.key('sofia-marques').answer(asked))).status, 200, 'a page from before that is still open')
    assert.deepEqual([...new Set(rows(s, 'answers').map(a => a.request))], ['refunds/1', 'refunds/2', 'refunds/3'])
  })
  test('what was let in and what somebody read afterwards count on, also when GitHub shows our check no more', async t => {
    const s = await begin(t, BEFORE), { keep } = s.approval, came = (name: string, commit: string) => cameThrough(s.approval.github, keep, 6385411, name, commit)
    s.change('an-owner', 'one'); await s.approval.round(); await yes(s, 'sofia-marques', 'refunds/1')
    const merged = s.github.merge('refunds', 1), past = s.github.push('refunds', 'main', 'an-owner', { 'src/server.ts': 'nobody read this\n' })
    await yes(s, 'sofia-marques', `refunds/${past}`)
    inOrg(s); s.github.rename('refunds', NEW); later(t, 61); await s.approval.round()
    s.github.repos.get(NEW)!.checks.length = 0
    assert.equal(await came(NEW, merged), 'Rehearsal: Leila wrote it, Sofia read it.')
    assert.match((await came(NEW, past))!, /Sofia read it/)
    assert.equal(await came(NEW, s.github.push(NEW, 'main', 'an-owner', { 'src/server.ts': 'and nobody read this\n' })), undefined)
  })
  test('a commit that nobody has read yet gets its yes under the old address and under the new one', async t => {
    const s = await begin(t, BEFORE), past = s.github.push('refunds', 'main', 'an-owner', { 'src/server.ts': 'nobody read this\n' }), sofia = await s.visitor('sofia-marques'), open = await sofia.page(`refunds/${past}`)
    inOrg(s); s.github.rename('refunds', NEW); later(t, 61); await s.approval.round()
    assert.equal((await sofia.page(`refunds/${past}`)).id, `${NEW}/${past}`)
    const asked = JSON.parse((await sofia.ask('POST', `/requests/${open.id}/ask`, { digest: open.digest })).text)
    assert.equal((await sofia.ask('POST', `/requests/${open.id}/yes`, s.key('sofia-marques').answer(asked))).status, 200)
    assert.ok(await cameThrough(s.approval.github, s.approval.keep, 6385411, NEW, past))
  })
})

describe('Old addresses lead on', () => {
  test('from the old name and from the name of the app to the one of today', async t => {
    const s = await begin(t, BEFORE); s.change('an-owner', 'one'); await s.approval.round()
    const sofia = await s.visitor('sofia-marques'), to = async (path: string): Promise<[number, string | undefined]> => { const { status, headers } = await sofia.ask('GET', path); return [status, headers.location] }, commit = s.github.repos.get('refunds')!.branches.main!
    assert.deepEqual(await to('/requests/refunds/1'), [200, undefined], 'before, it is an address like any other')
    inOrg(s); s.github.rename('refunds', NEW); later(t, 61); await s.approval.round()
    for (const rest of ['1', '999', commit]) assert.deepEqual(await to(`/requests/refunds/${rest}`), [303, `/requests/${NEW}/${rest}`])
    assert.deepEqual([(await to(`/requests/${NEW}/1`))[0], (await to(`/requests/${NEW}/999`))[0], (await to('/requests/platform-deployments/999'))[0]], [200, 404, 404])
    // Nothing that is no address of a request leads anywhere.
    for (const path of ['/requests/refunds', '/requests/refunds/1/yes', '/requests/refunds/1%0d%0aset-cookie:x', '/requests//evil.example/1', '/requests/loyalty/1']) assert.notEqual((await to(path))[0], 303, path)
    const start = await s.visitor('sofia-marques'); assert.match((await start.page('refunds/1')).text, new RegExp(`Read a change in ${NEW}`))
  })
  test('somebody who is not signed in signs in first', async t => {
    const s = await begin(t, BEFORE); inOrg(s)
    const { status, headers } = await new Visit(ADDRESS, s.at).ask('GET', '/requests/refunds/1')
    assert.deepEqual([status, headers.location], [303, '/sign-in?to=%2Frequests%2Frefunds%2F1'])
  })
})

describe('In the minute in between, when company-org and GitHub do not say the same name', () => {
  test('In the minute in between: company-org is first, nothing counts as refused, and everything goes on', async t => {
    const s = await begin(t, BEFORE), one = s.change('an-owner', 'one')
    inOrg(s)
    await s.approval.round()
    assert.match(check(s, one.head), WAITS, 'it is one of ours, and nobody from outside')
    assert.match(await yes(s, 'sofia-marques', `${NEW}/1`), /^Yes\./)
    assert.equal(check(s, one.head), READ)
    assert.equal(s.said.some(line => /422|404|there is/i.test(line)), false, s.said.join('\n'))
    const page = (await (await s.visitor('sofia-marques')).page('refunds/1')).text
    assert.match(page, /href="https:\/\/github\.com\/pavedroads\/refunds\/pull\/1\/files"/, 'a link to where it lies right now')
  })
  test('In the minute in between: GitHub is first here, because we read company-org half a minute ago. The page looks again by itself, and nothing is lost', async t => {
    const s = await begin(t, BEFORE), one = s.change('an-owner', 'one'), sofia = await s.visitor('sofia-marques')
    await s.approval.round(); await yes(s, 'sofia-marques', 'refunds/1')
    // GitHub has both. What it shows us of company-org is from before.
    const old = s.github.repos.get('company-org')!.branches.main!
    s.github.push('company-org', 'main', 'an-owner', { 'repositories.yaml': LINES }); const next = s.github.repos.get('company-org')!.branches.main!
    s.github.repos.get('company-org')!.branches.main = old
    s.github.rename('refunds', NEW); later(t, 61)
    const { status, text } = await sofia.ask('GET', '/requests/refunds/1')
    assert.deepEqual([status, /<h1>(.*?)<\/h1>\n<p>(.*?)<\/p>/.exec(text)!.slice(1)], [404, ['Not here yet', 'We can&#39;t find the repository refunds right now. That happens for about a minute while it gets another name. This page looks again by itself.']])
    assert.match(text, /content="5;url=\/requests\/refunds\/1\?looked=1"/)
    await s.approval.round()
    assert.equal(check(s, one.head), READ, 'no check is taken back')
    assert.equal(s.approval.keep.untold().length, 0, 'and Pave hears nothing')
    s.github.repos.get('company-org')!.branches.main = next; later(t, 100)
    await s.approval.round()
    assert.deepEqual([check(s, one.head), (await sofia.page('refunds/1')).id], [READ, `${NEW}/1`])
  })
  test('In the minute in between: the new address of a change, seconds after its line came into company-org, is not here yet, and opens at the next look', async t => {
    const s = await begin(t, BEFORE); s.change('an-owner', 'one'); await s.approval.round()
    const sofia = await s.visitor('sofia-marques'), at = `/requests/${NEW}/1`
    s.github.push('company-org', 'main', 'an-owner', { 'repositories.yaml': LINES })
    const { status, text } = await sofia.ask('GET', at)
    assert.deepEqual([status, /<h1>(.*?)<\/h1>\n<p>(.*?)<\/p>/.exec(text)!.slice(1)], [404, ['Not here yet', `We can&#39;t find the repository ${NEW} right now. That happens for about a minute while it gets another name. This page looks again by itself.`]])
    assert.equal((await sofia.ask('GET', /content="5;url=([^"]+)"/.exec(text)![1]!)).status, 200)
    // Nobody waits for something that will never come.
    for (const path of [`/requests/${NEW}/999`, '/requests/loyalty/1', '/requests/product-api-loyalty/1']) assert.match((await sofia.ask('GET', path)).text, /No open request has this name/, path)
  })
  test('the new name came into company-org past us: the page says that Security has to look first', async t => {
    const s = await begin(t, BEFORE); s.change('an-owner', 'one'); s.approval.keep.setFact('first key', 'today'); await s.approval.round()
    const commit = s.github.push('company-org', 'main', 'an-owner', { 'repositories.yaml': LINES }); s.github.rename('refunds', NEW); later(t, 61); await s.approval.round()
    const sofia = await s.visitor('sofia-marques'), says = /<p>We can&#39;t find the repository (refunds|product-api-refunds) right now\. A change in company-org came past us, and Security has to look at it first\. This page looks again by itself\.<\/p>/
    for (const name of ['refunds', NEW]) assert.match((await sofia.ask('GET', `/requests/${name}/1`)).text, says, name)
    s.approval.keep.setFact(`agreed company-org ${commit}`, 'an-owner read it'); s.approval.around.forget(); await s.approval.round()
    assert.equal((await sofia.page('refunds/1')).id, `${NEW}/1`)
  })
  test('a new name at GitHub makes us read company-org anew at once', async t => {
    const s = await begin(t, BEFORE), one = s.change('an-owner', 'one')
    await s.approval.round()
    later(t, 55); await s.approval.around.now()                                              // company-org is read here, and once more after half a minute
    s.github.push('company-org', 'main', 'an-owner', { 'repositories.yaml': LINES }); s.github.rename('refunds', NEW)
    later(t, 6); await s.approval.round()                                                    // GitHub is asked for its names again, and company-org would be 6 seconds old
    assert.match(check(s, one.head), WAITS)
    assert.deepEqual([...s.approval.desk.open.values()].map(o => o.request.id), [`${NEW}/1`])
  })
  test('a pass is made for the name that GitHub has now, and a refused name is asked again soon', async t => {
    const github = await new FakeGitHub().start(t), passes = (): string[] => github.asked.filter(a => a.includes('access_tokens')), mine = new GitHub({ address: github.address, organisation: 'pavedroads', jwt: async () => 'test' }), ISSUES = { issues: 'write' } as const
    github.repo('refunds', { 'app.yaml': 'one' }); mine.names = name => name === 'company-org' ? ['company-org'] : [NEW, 'refunds']
    for (const name of [NEW, 'refunds']) assert.equal(await mine.file(name, 'app.yaml', 'main'), 'one')
    assert.equal(passes().length, 2, 'the new name is refused once, and not with each question')
    assert.equal((await mine.send('POST', NEW, 'issues', { title: 'An alarm' }, ISSUES)).number, 1)
    // GitHub has the new name now, and the pass from before still opens the same repository. GitHub leads each question on, and what is written stays what it is.
    github.rename('refunds', NEW)
    assert.equal(await mine.file(NEW, 'app.yaml', 'main'), 'one')
    assert.equal((await mine.send('POST', NEW, 'issues', { title: 'Another one' }, ISSUES)).number, 2)
    await mine.send('PATCH', NEW, 'issues/2', { state: 'closed' }, ISSUES)
    assert.deepEqual(github.repos.get(NEW)!.issues.map(i => [i.title, i.state]), [['An alarm', 'open'], ['Another one', 'closed']])
    later(t, 11); github.asked.length = 0
    assert.equal(await mine.file(NEW, 'app.yaml', 'main'), 'one')
    assert.deepEqual(github.asked.map(a => a.replace(/\?.*/, '')), ['POST /app/installations/7/access_tokens', `GET /repos/pavedroads/${NEW}/contents/app.yaml`])
    // Neither name is there: it says so, and the first name counts for what it says.
    github.repos.delete(NEW); github.moved.clear(); mine.names = () => ['product-api-gone', 'gone']
    for (const say of [/no token for product-api-gone: 422/, /no gone for us right now/]) await assert.rejects(mine.file('gone', 'app.yaml', 'main'), (error: Said) => error instanceof Said && error.status === 422 && say.test(error.message))
  })
})

describe('A repository that only has the name of an app is none of ours', () => {
  const lists = readCompany(files({ 'repositories.yaml': LINES }))
  test('what GitHub lists, and what we make of it', () => {
    assert.deepEqual(asWeCallThem(lists, ['company-org', 'refunds', 'payments', 'team-checkout']), ['company-org', NEW, 'payments', 'team-checkout'], 'before GitHub has the new name')
    assert.deepEqual(asWeCallThem(lists, ['company-org', NEW, 'payments']), ['company-org', NEW, 'payments'])
    assert.deepEqual(asWeCallThem(lists, [NEW, 'refunds', 'product-web-refunds', 'product-api-payments', 'loyalty']), [NEW, 'loyalty'], 'the old name taken once more, another type, and a name that company-org does not say')
    assert.deepEqual(asWeCallThem(lists, ['product-web-loyalty', 'company-org', 'loyalty', 'fees']), ['company-org', 'fees'], 'two strange ones that would stand in our memory under one name')
    assert.deepEqual([asWeCallThem(lists, ['app-api-refunds', 'company-org']), asWeCallThem(lists, ['refunds', 'app-api-refunds'])], [[NEW, 'company-org'], [NEW]], 'the name in the middle, and the newest one that is there counts')
    for (const name of ['refunds', 'app-api-refunds', NEW]) assert.deepEqual([onGitHub(lists, name), appNamed(lists, name)!.app], [[NEW, 'app-api-refunds', 'refunds'], 'refunds'])
    assert.deepEqual([onGitHub(lists, 'product-web-refunds'), appNamed(lists, 'product-web-refunds'), onGitHub(lists, 'company-org'), onGitHub(lists, 'payments')], [['product-web-refunds'], undefined, ['company-org'], ['payments']])
  })
  test('it gets no check of ours, and no yes that somebody gave to the real one', async t => {
    const s = await begin(t, BEFORE), one = s.change('an-owner', 'one')
    await s.approval.round(); await yes(s, 'sofia-marques', 'refunds/1')
    inOrg(s); s.github.rename('refunds', NEW); later(t, 61); await s.approval.round()
    for (const name of ['refunds', 'product-web-refunds']) {
      s.github.moved.clear(); s.github.repo(name)
      const evil = s.change('an-owner', 'one', { 'src/server.ts': 'evil\n' }, name)
      later(t, 61); await s.approval.round(); await s.approval.round(true)
      assert.equal(s.github.check(name, evil.head), undefined, name)
      assert.deepEqual([...s.approval.desk.open.values()].map(o => [o.request.id, o.request.head]), [[`${NEW}/1`, one.head]], name)
      const seen = await (await s.visitor('yuki-tanaka')).page(`${name}/1`)
      assert.ok(seen.id === (name === 'refunds' ? `${NEW}/1` : ''), `${name}: ${seen.id}`)
    }
  })
})

test('Two lines for one app: the last list without a mistake counts, and whoever takes one line out again gets through', async t => {
  // Two changes of company-org, each of them right alone, and merged in the same moment.
  const s = await begin(t, BEFORE), [one, two] = ['product-api-loyalty: merchants\n', 'product-web-loyalty: checkout\n'], work = s.change('an-owner')
  inOrg(s, OLDER + one); await s.approval.round()
  inOrg(s, OLDER + one + two); await s.approval.round()
  const { company, unreadable } = await s.approval.around.now()
  assert.deepEqual([unreadable, company.apps.get('loyalty')?.repository, company.apps.get('refunds')?.repository], [[{ repository: 'company-org', path: 'repositories.yaml' }], 'product-api-loyalty', 'refunds'])
  await yes(s, 'sofia-marques', `refunds/${work.number}`); assert.equal(check(s, work.head), READ, 'everything else goes on')
  s.approval.keep.setFact('first key', 'today')
  const said = async (branch: string, lines: string): Promise<string> => {
    const head = s.github.push('company-org', branch, 'an-owner', { 'repositories.yaml': lines }); s.github.green('company-org', head, 'repository'); s.github.pull('company-org', branch, 'an-owner'); await s.approval.round()
    const c = s.github.check('company-org', head); return `${c.conclusion ?? c.status}: ${c.output.title}`
  }
  assert.equal(await said('mend', OLDER + one), 'in_progress: an-owner wrote it. an-owner can say yes.')
  assert.match(await said('evil', `${OLDER}product-job-loyalty: merchants\n`), /^in_progress: product-job-loyalty has to say that it was product-api-loyalty before\./)
})

describe('What stands in the memory of this machine', () => {
  test('an app stands there under its one name, and everything else as it is', () => {
    for (const [name, wanted] of [[NEW, 'refunds'], ['refunds', 'refunds'], [`${NEW}/12`, 'refunds/12'], [`product-web-merchant-app/${'a'.repeat(40)}`, `merchant-app/${'a'.repeat(40)}`], ['company-org/3', 'company-org/3'], ['platform-deployments/12', 'platform-deployments/12'], ['team-checkout/1', 'team-checkout/1'], ['R-1077', 'R-1077'], ['app-db-refunds/1', 'app-db-refunds/1']] as const) { assert.equal(kept(name), wanted); assert.equal(kept(kept(name)), wanted, 'twice is the same as once') }
  })
  test('a file of the program before counts as it is, also when we begin again in the middle of it all', async t => {
    const folder = await mkdtemp(join(tmpdir(), 'names-')), file = join(folder, 'approval.db'); t.after(() => rm(folder, { recursive: true }))
    // Written as the program before this change wrote it, line by line.
    new Keep(file).db.close()
    const db = new DatabaseSync(file), at = '2026-12-25T09:00:00.000Z'
    db.prepare('INSERT INTO answers VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)').run('refunds/12', 'd1', 'h1', 'sofia-marques', 1, 'yes', '', 'Read a change in refunds', '{}', at)
    db.prepare('INSERT INTO let_in VALUES (?, ?, ?, ?, ?)').run('refunds', 12, 'h1', 'Leila wrote it, Sofia read it.', at)
    db.prepare('INSERT INTO checks VALUES (?, ?, ?, ?)').run('refunds', 'h1', 5, '{"conclusion":"success"}')
    db.prepare('INSERT INTO facts VALUES (?, ?, ?)').run('agreed refunds c1', 'Sofia read it.', at)
    const all = (): unknown[] => ['answers', 'let_in', 'checks', 'facts'].map(table => db.prepare(`SELECT * FROM ${table}`).all()), before = all()
    for (let begun = 0; begun < 3; begun++) {
      const keep = new Keep(file)
      for (const name of ['refunds', NEW]) {
        assert.deepEqual(keep.answers(`${name}/12`, 'd2', 'd1').map(a => [a.account, a.answer, a.standIn]), [['sofia-marques', 'yes', true]], name)
        assert.deepEqual([keep.answers(`${name}/12`, 'd2').length, keep.earlier(`${name}/12`, 'd2').length, keep.earlier(`${name}/12`, 'd2', 'd1').length], [0, 1, 0], name)
        assert.deepEqual([keep.wasLetIn(name, 12, 'h1')?.title, keep.check(name, 'h1')?.id, keep.wasLetIn(name, 13, 'h1')], ['Leila wrote it, Sofia read it.', 5, undefined], name)
      }
      assert.equal(keep.takeBack('sofia-marques', 'a try'), 0, 'a yes that let something in is not asked again')
      assert.deepEqual(all(), before, 'nothing is written anew, so nothing can be cut off in the middle')
      keep.db.close()
    }
    const keep = new Keep(file); keep.stop(NEW, 12, 'h1'); assert.equal(keep.wasLetIn('refunds', 12, 'h1'), undefined); keep.db.close(); db.close()
  })
})
