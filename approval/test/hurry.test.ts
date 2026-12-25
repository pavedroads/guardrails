import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { Pave } from '../calls.ts'
import type { Seen } from '../desk.ts'
import type { Visit } from '../rehearse.ts'
import type { StandInKey } from '../stand-in-key.ts'
import { IMAGE, PAVE, begin, cell, played } from './begin.ts'
import { files, teamText } from './people.ts'

const OTHER = `sha256:${'b'.repeat(64)}`
/** One pave-approval, a Pave that only listens, and an image that the clusters run. */
async function hour(t: any, org: Record<string, string> = {}) {
  const heard: any[] = [], permits: string[] = [], it = { silent: false, old: false, records: [] as any[] }
  const pave: Pave = {
    async call(_, path, body) {
      if (it.silent) throw new Error('nobody there')
      if (path === '/v1/approval/orders') { const paper = JSON.parse((body as any).paper); heard.push(paper); return Response.json({ paper: 'x', ...(paper.to === 'pave' && !it.old ? { record: `R-${2000 + heard.length}`, ...(paper.order === 'not-me' ? { back: 'R-1099' } : {}) } : {}) }, { status: 202 }) }
      if (path === '/v1/approval/asks') return Response.json([])
      if (path.startsWith('/v1/approval/records')) return Response.json([...heard.map((h, i) => ({ record: `R-${2001 + i}`, asked: { person: h.by, at: '2026-12-25T10:00:00Z' } })), { record: 'R-1500', asked: { person: 'another-owner', at: '2026-12-25T10:00:00Z' } }, ...it.records])
      return Response.json({})
    },
    order: async (name, by, order = 'out') => JSON.stringify({ to: 'people', order, name, by }), hurry: async order => JSON.stringify({ to: 'pave', ...order }),
  }
  const s = await begin(t, played(org), { pave, production: () => ({ look: async () => [], own: async () => [], back: async () => undefined, permit: async (seen: Seen) => { permits.push(seen.request.cell!.image); return 'a permit' }, answer: async () => ({}), practice: async () => false }) })
  s.github.repo('payments')
  s.github.repo('agents', { 'upkeep/agent.yaml': 'name: upkeep\nlevels: {versions: {checkout: 2}}\n' })
  s.github.push('deployments', 'main', PAVE, { 'apps/payments/production.yaml': cell('production', { app: 'payments', version: 'v2.0.0', image: `"${OTHER}"` }), 'apps/payments/staging.yaml': cell('staging', { app: 'payments', version: 'v2.0.0', image: `"${OTHER}"` }) })
  /** Pave asks to put this image of refunds live. */
  const release = (record = 'R-1077', image = IMAGE): { id: string, number: number, head: string } => {
    const branch = `pave/${record}`, head = s.github.push('deployments', branch, PAVE, { 'apps/refunds/production.yaml': cell('production', { record, image: `"${image}"` }) })
    s.github.green('deployments', head, 'repository')
    const number = s.github.pull('deployments', branch, PAVE, { body: `Run record: ${record}` })
    return { id: `deployments/${number}`, number, head }
  }
  const touch = async (v: Visit, k: StandInKey, path: string, reason = 'The laptop was stolen'): Promise<{ status: number, say: string, to?: string }> => {
    const asked = await v.ask('POST', `${path}/ask`, { reason })
    if (asked.status !== 200) return { status: asked.status, ...JSON.parse(asked.text) }
    const done = await v.ask('POST', `${path}/do`, { reason, key: k.answer(JSON.parse(asked.text)) })
    return { status: done.status, ...JSON.parse(done.text) }
  }
  const as = async (name: string) => { const v = await s.visitor(name), k = s.key(name); return { v, touch: (path: string, reason?: string) => touch(v, k, path, reason), yes: (id: string) => v.yes(id, k), page: async (path: string) => (await v.ask('GET', path)).text } }
  const issues = (repository: string): any[] => s.github.repos.get(repository)!.issues
  /** Five minutes later: whatever failed is tried again. */
  const later = async (): Promise<void> => { s.approval.keep.db.exec('UPDATE hurry_steps SET next = NULL'); await s.approval.round() }
  await s.approval.round()
  return { ...s, it, later, heard, permits, release, person: as, issues, papers: (to: string) => heard.filter(h => h.to === to).map(h => h.order), check: (id: string, head: string) => s.github.check(id.split('/')[0]!, head) }
}
/** Two owners with passkeys of their own, as real people. */
async function owners(s: Awaited<ReturnType<typeof hour>>, names = ['an-owner', 'another-owner']): Promise<void> {
  for (const name of names) { const v = await s.visitor(name), k = s.key(name); await v.ask('POST', '/keys/add', k.register(JSON.parse((await v.ask('POST', '/keys/ask', {})).text))); const { id } = s.approval.passkeys.waiting()[0]!; s.approval.passkeys.confirm(id, { account: 'the console', what: s.approval.passkeys.confirmText(id) }) }
  s.approval.around.forget()
}
const TWO = { 'strong-accounts.yaml': 'github: {platform: an-owner, security: another-owner}\n' }

describe('Going back and stopping wait for nobody', () => {
  test('That was not me', async t => {
    const s = await hour(t), sofia = await s.person('sofia-marques'), live = s.release(), waits = s.change('an-owner')
    s.github.repos.get('refunds')!.runs.length = 0                                        // our own check has not ended there, so this yes is not used yet
    await s.approval.round()
    await sofia.yes(live.id); await sofia.yes(`refunds/${waits.number}`)
    assert.equal(s.check(live.id, live.head).conclusion, 'neutral')
    const list = await sofia.page('/not-me'), number = /href="\/not-me\/(\d+)"><b>Put refunds live for the first time</.exec(list)?.[1]
    assert.ok(number, 'the yes stands in the list of Sofia')
    assert.match(await sofia.page(`/not-me/${number}`), /<button type="button" id="go" class="stop">That was not me<\/button>/)
    const said = JSON.parse((await sofia.v.ask('POST', `/not-me/${number}`, {})).text)
    assert.equal(said.say, 'It has stopped. Security is called.')
    await s.approval.round()
    // The release stops, and what was not used yet is asked again.
    assert.deepEqual([s.check(live.id, live.head).conclusion, s.check(live.id, live.head).output.title], ['failure', 'Sofia said no: The yes with this name was not theirs'])
    assert.deepEqual(s.approval.keep.answers(`refunds/${waits.number}`, (await sofia.v.page(`refunds/${waits.number}`)).digest), [])
    // Pave sends every call back, and every sign-in of theirs ends.
    assert.deepEqual(s.heard.filter(h => h.to === 'pave').map(h => [h.order, h.about, h.record]), [['not-me', 'sofia-marques', 'R-1077']])
    await s.later(); await s.later()
    assert.deepEqual(s.papers('people'), ['out', 'in'], 'once, or they would be thrown out again and again')
    assert.match(await sofia.page(said.to), /every call goes back to the version before: R-1099/)
    // The image is blocked: another release with it gets no permit, whoever says yes.
    const again = s.release('R-1078'), yuki = await s.person('yuki-tanaka')
    await s.approval.round()
    await assert.rejects(yuki.yes(again.id), /Security has blocked this image/)
    assert.equal(s.permits.length, 1)
    // Security is called at once, and the public text names nobody.
    const [alarm] = s.issues('guardrails')
    assert.equal(alarm.title, 'Alarm: something for Security (rehearsal)')
    assert.match(alarm.body, /For: Amara Mensah and Daniel Cho\./)
    assert.doesNotMatch(alarm.body, /@/, 'a rehearsal calls no real person')
    assert.doesNotMatch(alarm.title + alarm.body, /sofia|refunds|R-1077/i)
    // Sofia's key counts again only when one person from Security has confirmed it, and not by themselves.
    await assert.rejects(sofia.yes(`refunds/${waits.number}`), /You have no confirmed passkey|You are not one of those we ask/)
    const [key] = s.approval.passkeys.waiting(), confirm = async (name: string): Promise<number> => { const v = await s.visitor(name), asked = await v.ask('POST', `/keys/${key!.id}/ask`, {}); return asked.status !== 200 ? asked.status : (await v.ask('POST', `/keys/${key!.id}/confirm`, s.key(name).answer(JSON.parse(asked.text)))).status }
    assert.deepEqual([await confirm('sofia-marques'), await confirm('yuki-tanaka'), await confirm('amara-mensah')], [403, 403, 200])
    await sofia.yes(`refunds/${waits.number}`)
    await s.approval.round()
    assert.match(await sofia.page(said.to), /The key of Sofia Marques counts again/)
    // One issue calls for both. It stays open until the image is settled too, and closes by itself.
    const block = s.approval.hurry.open('block')[0]!
    assert.equal(alarm.state, 'open')
    assert.match(alarm.said.at(-1), new RegExp(`^This is over since \\d\\d:\\d\\d UTC\\. Security has confirmed a passkey of theirs again\\. One thing is left: the image that came in with that yes stays blocked until two people take the block away\\. .*/hurry/${block.n}$`))
    assert.equal((await (await s.person('amara-mensah')).touch(`/hurry/${block.n}`)).status, 200)
    assert.match((await (await s.person('daniel-cho')).touch(`/hurry/${block.n}`)).say, /It is over/)
    await s.approval.round(); await s.approval.round()
    assert.deepEqual([alarm.state, alarm.said.length], ['closed', 2])
    assert.match(alarm.said.at(-1), /^The block of the image is over since .* UTC\. Two people agreed\.$/)
  })
  test('that was not me, said to Pave: this machine does its half, and calls nobody a second time', async t => {
    const s = await hour(t), sofia = await s.person('sofia-marques'), live = s.release()
    await s.approval.round(); await sofia.yes(live.id)
    s.it.records = [{ record: 'R-1077', ask: 'release', asked: { person: 'leila-haddad', at: '2026-12-25T10:00:00Z' }, notMe: [{ person: 'sofia-marques', at: '2026-12-25T10:05:00Z' }] }]
    await s.approval.round(); await s.approval.round()
    assert.equal(s.check(live.id, live.head).conclusion, 'failure')
    assert.equal(s.approval.passkeys.keysOf('sofia-marques').length, 0)
    assert.deepEqual([s.papers('pave'), s.papers('people'), s.issues('guardrails').length], [[], ['out', 'in'], 0])
    assert.equal(s.approval.hurry.open('not-me').length, 1, 'once, however often Pave says it')
  })
  test('a played person of Security confirms played keys, and never the key of a real account', async t => {
    const s = await hour(t, TWO), v = await s.visitor('an-owner'), k = s.key('an-owner')
    await v.ask('POST', '/keys/add', k.register(JSON.parse((await v.ask('POST', '/keys/ask', {})).text)))
    const { id } = s.approval.passkeys.waiting()[0]!, amara = await s.visitor('amara-mensah')
    assert.equal((await amara.ask('POST', `/keys/${id}/ask`, {})).status, 403)
    assert.equal(s.approval.passkeys.keysOf('an-owner').length, 0)
  })
  test('a real person says it, without a yes to name: the real people of Security are called, and the console can confirm the key', async t => {
    const s = await hour(t, TWO)
    await owners(s)
    const { status } = await (await s.visitor('an-owner')).ask('POST', '/not-me/key', {})
    await s.approval.round()
    const alarm = s.issues('guardrails').find(i => i.labels.some((l: any) => l.name === 'alarm'))
    assert.deepEqual([status, alarm.title, [...alarm.assignees].sort(), s.approval.passkeys.keysOf('an-owner').length], [200, 'Alarm: something for Security', ['an-owner', 'another-owner', 'owners-second'], 0], 'every account of theirs')
    assert.match(alarm.body, /@another-owner/)
    assert.deepEqual(s.papers('people'), ['out', 'in'])
  })
  test('only your own yes can be the one that was not yours', async t => {
    const s = await hour(t), sofia = await s.person('sofia-marques'), live = s.release()
    await s.approval.round(); await sofia.yes(live.id)
    const yuki = await s.person('yuki-tanaka'), answer = await yuki.v.ask('POST', '/not-me/1', {})
    assert.equal(answer.status, 403)
    assert.doesNotMatch(await yuki.page('/not-me'), /refunds/)
    assert.equal(s.approval.passkeys.keysOf('yuki-tanaka').length, 1)
  })

  test('One person from Security puts somebody out, and two let them in again', async t => {
    const s = await hour(t), owen = await s.person('owen-price'), amara = await s.person('amara-mensah'), { number } = s.change('an-owner')
    s.github.repos.get('refunds')!.runs.length = 0
    await s.approval.round(); await owen.yes(`refunds/${number}`)
    const page = await amara.page('/hurry/out/owen-price')
    assert.match(page, /<h1>Put Owen Price out<\/h1>\n<p class="exactly">owen-price, engineer in Checkout<\/p>/)
    assert.match(page, /<button type="button" id="go" class="stop">Put Owen Price out<\/button>/)
    assert.equal((await amara.touch('/hurry/out/owen-price', ' ')).say, 'Say in a few words why. Others have to understand it later.')
    const { status, say, to } = await amara.touch('/hurry/out/owen-price')
    assert.deepEqual([status, say], [200, 'Owen Price is out.'])
    // From the same second: no page, no key, no yes, and nobody waits for them.
    assert.deepEqual([(await owen.v.ask('GET', '/')).status, s.approval.passkeys.keysOf('owen-price', true).length], [403, 0])
    await s.approval.round()
    assert.equal(s.approval.passkeys.keysOf('owen-price', true).length, 0, 'and no round gives them a new key')
    assert.equal(s.approval.keep.db.prepare("SELECT count(*) AS n FROM answers WHERE account = 'owen-price' AND void IS NULL").get()!.n, 0)
    assert.match(s.approval.desk.open.get(`refunds/${number}`)!.title, /Leila wrote it\. Sofia, Yuki, Marta, Ravi or Chloe can read it/)
    assert.deepEqual(s.heard.map(h => [h.to, h.order, h.name ?? h.about, h.by, h.reason]), [['pave', 'out', 'owen-price', 'amara-mensah', 'The laptop was stolen'], ['people', 'out', 'owen-price', 'amara-mensah', undefined]])
    const [issue] = s.issues('org')
    assert.match(issue.body, /For: Sofia Marques\./)                                       // the lead
    assert.doesNotMatch(issue.title + issue.body, /owen|laptop/i)
    assert.match(issue.body, /^Security put somebody of your team out, in a hurry\..*\n\n\*\*What to do now:\*\* Talk to them, by voice\./)
    assert.match(await amara.page(to!), /Owen Price is out[\s\S]*Amara: The laptop was stolen \(rehearsal\)[\s\S]*Pave has written it down as R-2001/)
    // In again: Amara alone is not enough, and Owen's colleague Leila is none of the two.
    assert.match((await (await s.person('leila-haddad')).touch(to!)).say, /^No\. Two people end this: /)
    assert.equal((await amara.touch(to!)).say, 'Your yes is kept. One more has to say it.')
    assert.match((await amara.touch(to!)).say, /^Your yes is there\. /)
    assert.equal((await owen.v.ask('GET', '/')).status, 403)
    assert.equal((await (await s.person('daniel-cho')).touch(to!)).say, 'It is over. The rest goes its way.')
    await s.approval.round()
    assert.equal((await owen.v.ask('GET', '/')).status, 200)
    assert.deepEqual(s.heard.slice(2).map(h => [h.to, h.order]), [['pave', 'out again'], ['people', 'in']])
    assert.equal(issue.state, 'closed')
    assert.match(issue.said.at(-1), /^This is over since \d\d:\d\d UTC\. Two people agreed\.$/)
  })
  test('nobody else puts somebody out, nobody puts themselves out, and a played key puts out no real account', async t => {
    const s = await hour(t), tries: [string, string, RegExp][] = [['sofia-marques', 'owen-price', /^No\. Only Security puts somebody out\. Ask Amara or Daniel\./], ['tom-okafor', 'owen-price', /Only Security/], ['amara-mensah', 'amara-mensah', /You can't put yourself out/], ['amara-mensah', 'an-owner', /You are played in a rehearsal/], ['amara-mensah', 'nobody-here', /Nobody and nothing here has this name/]]
    for (const [who, whom, why] of tries) assert.match((await (await s.person(who)).touch(`/hurry/out/${whom}`)).say, why)
    assert.deepEqual([s.heard.length, s.approval.hurry.open().length], [0, 0])
  })
  test('Security blocks an image alone, and taking the block away takes two', async t => {
    const s = await hour(t), amara = await s.person('amara-mensah'), path = `/hurry/block/${'b'.repeat(64)}`
    assert.match(await amara.page('/hurry/block'), /<b>payments v2\.0\.0<\/b><span>in production and staging, bbbbbbbbbbbb<\/span>/)
    assert.match((await (await s.person('tom-okafor')).touch(path)).say, /Only Security blocks an image/)
    const { to, say } = await amara.touch(path, 'It sends card numbers away')
    assert.equal(say, 'payments v2.0.0 is blocked.')
    const release = s.release('R-1080', OTHER)
    await s.approval.round()
    await assert.rejects((await s.person('sofia-marques')).yes(release.id), /Security has blocked this image/)
    assert.deepEqual([s.permits, s.heard.map(h => [h.order, h.about, h.app, h.rehearsal])], [[], [['block', OTHER, 'payments', true]]])
    assert.equal(s.issues('payments')[0].title, 'An image was blocked (rehearsal)')
    // Tom from Platform may be the first one, but then one from Security has to follow.
    const tom = await s.person('tom-okafor')
    assert.equal((await tom.touch(to!)).say, 'Your yes is kept. One more has to say it.')
    assert.match((await (await s.person('elin-berg')).touch(to!)).say, /One of the two has to be Amara or Daniel/)
    assert.equal((await (await s.person('daniel-cho')).touch(to!)).say, 'It is over. The rest goes its way.')
    await s.approval.round()
    await (await s.person('sofia-marques')).yes(release.id)
    assert.deepEqual(s.permits, [OTHER])
  })
  test('everybody of us pauses an agent alone, and starting it again takes two', async t => {
    const s = await hour(t), leila = await s.person('leila-haddad')
    const { say, to } = await leila.touch('/hurry/agent/upkeep', 'It changes the wrong lines')
    assert.equal(say, 'upkeep is paused.')
    await s.approval.round()
    assert.deepEqual(s.heard.map(h => [h.order, h.about, h.by, h.n, Number.isNaN(Date.parse(h.at))]), [['agent', 'upkeep', 'leila-haddad', 1, false]])
    assert.equal((await leila.touch(to!)).say, 'Your yes is kept. One more has to say it.')
    // Another reason stands beside the first one, and each has to be agreed away by itself.
    const second = await (await s.person('sofia-marques')).touch('/hurry/agent/upkeep', 'It works at night')
    assert.match((await (await s.person('marta-nowak')).touch(to!)).say, /It is over/)
    assert.deepEqual(s.approval.hurry.open('agent').map(e => e.reason), ['It works at night'])
    await s.approval.round()
    assert.deepEqual(s.heard.at(-1).people, ['leila-haddad', 'marta-nowak'], 'Pave hears who agreed')
    assert.notEqual(second.to, to)
    assert.equal((await leila.touch('/hurry/agent/all', 'Nobody knows which one it is')).say, 'All agents are paused.')
    assert.match((await leila.touch('/hurry/agent/nobody')).say, /Nobody and nothing here has this name/)
  })
})

describe('What works while Pave is down', () => {
  test('all that this machine decides ends at once, and the rest goes out by itself when Pave is back', async t => {
    const s = await hour(t), amara = await s.person('amara-mensah'), owen = await s.person('owen-price')
    s.it.silent = true
    s.approval.keep.setFact('records since', new Date(Date.now() - 600_000).toISOString())
    assert.match(await amara.page('/hurry'), /Pave is silent\.[\s\S]*by hand/)
    const { to } = await amara.touch('/hurry/out/owen-price')
    await s.approval.round()
    assert.equal((await owen.v.ask('GET', '/')).status, 403)
    assert.equal(s.issues('org').length, 1)
    assert.match(await amara.page(to!), /<li class="missing"><b>Waits<\/b> Pave: /)
    s.it.silent = false
    await s.later(); await s.approval.round()
    assert.deepEqual([s.papers('pave'), s.papers('people'), s.issues('org').length], [['out'], ['out'], 1])
    assert.match(await amara.page(to!), /Sign-in: Pave has the order that ends it/)
  })
  test('GitHub is silent too: with the teams of a moment ago, whoever is out is out, and the page goes on', async t => {
    const s = await hour(t), amara = await s.person('amara-mensah'), owen = await s.person('owen-price')
    s.it.silent = true; s.github.down = true
    const { say, to } = await amara.touch('/hurry/out/owen-price')
    assert.equal(say, 'Owen Price is out.')
    assert.deepEqual([(await owen.v.ask('GET', '/')).status, (await s.approval.around.now()).company.teams.get('checkout')!.members.find(m => m.name === 'owen-price')!.away], [403, true])
    assert.match(await amara.page(to!), /<b>Waits<\/b> Told: /)
    assert.equal((await amara.v.ask('GET', '/hurry/block')).status, 200)
  })
  test('let in again before Pave is back: nothing goes out late', async t => {
    const s = await hour(t), amara = await s.person('amara-mensah')
    s.it.silent = true
    const { to } = await amara.touch('/hurry/out/owen-price')
    await amara.touch(to!); await (await s.person('daniel-cho')).touch(to!)
    s.it.silent = false
    await s.later(); await s.later()
    assert.deepEqual(s.heard, [])
  })
  test('GitHub is silent from the first touch until it is over: nobody is called late, and nothing is said that did not happen', async t => {
    const s = await hour(t), amara = await s.person('amara-mensah')
    await s.person('daniel-cho')
    s.github.down = true
    const { to } = await amara.touch('/hurry/out/owen-price')
    await amara.touch(to!); await (await s.person('daniel-cho')).touch(to!)
    assert.match(await amara.page(to!), /Told again: The first call has not gone out yet/)
    s.github.down = false
    await s.later(); await s.later()
    assert.equal(s.issues('org').length, 0)
    assert.match(await amara.page(to!), /Told again: Nothing had gone out/)
  })
  test('a Pave that takes the paper and does nothing with it is not believed', async t => {
    const s = await hour(t), amara = await s.person('amara-mensah')
    s.it.old = true
    const { to } = await amara.touch(`/hurry/block/${'b'.repeat(64)}`)
    await s.approval.round()
    assert.match(await amara.page(to!), /<b>Waits<\/b> Pave: Pave does not know this order yet/)
    s.it.old = false
    await s.later()
    assert.match(await amara.page(to!), /Pave has written it down as R-200\d/)
  })
})

describe('Pave brings what Security has decided already', () => {
  const pull = (s: Awaited<ReturnType<typeof hour>>, repository: string, tree: Record<string, string>, record: string): { id: string, head: string } => {
    const head = s.github.push(repository, `pave/${record}`, PAVE, tree)
    s.github.green(repository, head, repository === 'org' ? 'repository' : 'tool')
    return { id: `${repository}/${s.github.pull(repository, `pave/${record}`, PAVE, { body: `Run record: ${record}` })}`, head }
  }
  const real = { ...TWO, 'accounts.yaml': 'an-owner: 11\nanother-owner: 12\na-reader: 14\n', 'teams/checkout.yaml': teamText('checkout', m => m.replace('leila-haddad: engineer', 'leila-haddad: {role: engineer, playedBy: a-reader}')) }
  test('a real person who is out leaves org with the one touch that put them out', async t => {
    const s = await hour(t, real)
    await owners(s)
    assert.equal((await (await s.person('an-owner')).touch('/hurry/out/a-reader')).say, 'a-reader is out.')
    await s.approval.round()
    const line = { 'accounts.yaml': 'an-owner: 11\nanother-owner: 12\n', 'teams/checkout.yaml': teamText('checkout') }, other = pull(s, 'org', line, 'R-1500')
    await s.approval.round()
    assert.equal(s.github.check('org', other.head).status, 'in_progress', 'another run record is another ask')
    const gone = pull(s, 'org', line, 'R-2001')
    await s.approval.round()
    assert.equal(s.github.check('org', gone.head).conclusion, 'success', s.github.check('org', gone.head).output.title)
  })
  test('one line more in the same change, and somebody is asked', async t => {
    const s = await hour(t, real)
    await owners(s)
    await (await s.person('an-owner')).touch('/hurry/out/a-reader')
    const more = pull(s, 'org', { 'accounts.yaml': 'an-owner: 11\nanother-owner: 12\nevil: 66\n', 'teams/checkout.yaml': teamText('checkout') }, 'R-2001')
    await s.approval.round()
    assert.equal(s.github.check('org', more.head).status, 'in_progress')
  })
  test('one real person alone: the page says that one is enough, when the clusters follow, and what is left to do there', async t => {
    const s = await hour(t), about = `/hurry/block/${'b'.repeat(64)}`
    await owners(s, ['an-owner'])
    const me = await s.person('an-owner'), plainly = async (path: string): Promise<string> => (await me.page(path)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    assert.match(await plainly(about), /Ending it takes two people\. While there is no second real person, you are enough\./)
    await me.touch(about)
    assert.match(await plainly('/hurry/1'), /Waits Clusters: the line is on its way to the list that they follow/)
    s.github.push('guardrails', 'main', PAVE, { 'blocked.yaml': `# nothing yet\n- ${OTHER} # R-2001\n` }); s.approval.around.forget()
    assert.match(await plainly('/hurry/1'), /Done Clusters: the line stands on the list that they read every minute .*There is no second real person yet, so you are enough\./)
    assert.equal((await me.touch('/hurry/1')).say, 'It is over here. The clusters need one more step, by hand.')
    assert.match(await plainly('/hurry/1'), /Waits Clusters: the line still stands on the list that they follow/)
    s.github.push('guardrails', 'main', PAVE, { 'blocked.yaml': '# nothing yet\n' }); s.approval.around.forget()
    assert.match(await plainly('/hurry/1'), new RegExp(`Done Clusters: the line is off the list that they follow The clusters go on refusing it until somebody from Platform takes it back on their machine: blocked/lift ${OTHER}`))
    await s.approval.round()
    assert.match([...s.github.repos.values()].flatMap(r => r.issues as any[]).find(i => /^An image was blocked/.test(i.title)).said.at(-1), /UTC\. One person agreed, because there is no second real one yet\.$/)
  })
  test('the line of a blocked image: the touch of a real person counts for it, a played one does not', async t => {
    const line = `# nothing yet\n- ${OTHER} # R-2001\n`
    const s = await hour(t, TWO)
    await owners(s)
    await (await s.person('an-owner')).touch(`/hurry/block/${'b'.repeat(64)}`)
    await s.approval.round()
    const one = pull(s, 'guardrails', { 'blocked.yaml': line }, 'R-2001')
    await s.approval.round()
    assert.equal(s.github.check('guardrails', one.head).conclusion, 'success', s.github.check('guardrails', one.head).output.title)
    // Two take it away again. While somebody has blocked the same image anew, the line stays.
    s.github.push('guardrails', 'main', PAVE, { 'blocked.yaml': line }); s.approval.around.forget()
    for (const name of ['an-owner', 'another-owner']) await (await s.person(name)).touch('/hurry/1')
    await s.approval.round()
    const record = /R-\d+/.exec(s.approval.hurry.steps(1).find(step => step.step === 'pave again')!.says!)![0]
    const away = pull(s, 'guardrails', { 'blocked.yaml': '# nothing yet\n' }, record)
    await s.approval.round()
    assert.equal(s.github.check('guardrails', away.head).conclusion, 'success', s.github.check('guardrails', away.head).output.title)
    s.approval.keep.db.exec(`INSERT INTO hurry (what, about, more, by, stand_in, reason, text, proof, at) VALUES ('block', '${OTHER}', '{}', 'an-owner', 0, 'again', '', '{}', '2026-12-25T10:00:00Z')`)
    const late = pull(s, 'guardrails', { 'blocked.yaml': '# nothing yet\n\n' }, record)
    await s.approval.round()
    assert.notEqual(s.github.check('guardrails', late.head).conclusion, 'success')
    const p = await hour(t, TWO)
    await (await p.person('amara-mensah')).touch(`/hurry/block/${'b'.repeat(64)}`)
    await p.approval.round()
    const two = pull(p, 'guardrails', { 'blocked.yaml': line }, 'R-2001')
    await p.approval.round()
    assert.equal(p.github.check('guardrails', two.head).status, 'in_progress')
  })
})
