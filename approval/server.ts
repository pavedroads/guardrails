// pave-approval: its pages, and the rounds behind them. It listens on this machine, and the door leads here.
import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { openPave, type Pave } from './calls.ts'
import { inTime } from './clock.ts'
import { isSecurity, known, type Company } from './company.ts'
import { Desk, type Production, type Seen } from './desk.ts'
import { keyNews } from './from-outside.ts'
import { appJwt, GitHub } from './github.ts'
import { Hurry } from './hurry.ts'
import { hurryAnswer, hurryPage } from './hurry-page.ts'
import { Keep } from './keep.ts'
import { openKeys, signAsApp, signCall } from './keys.ts'
import { homePage, keysPage, requestPage, wordPage } from './page.ts'
import { Passkeys, Refused } from './passkeys.ts'
import { production } from './production.ts'
import { proofChecker } from './proofs.ts'
import { Registry } from './registry.ts'
import { StandInKey } from './stand-in-key.ts'
import { openBao } from './statement.ts'
import { plain } from './sheet.ts'
import { pageHeaders, Visitors } from './visitors.ts'
import { Around } from './world.ts'

export type Settings = {
  organisation: string, app: number, address: string, issuer: string, listen: string, api: string, site?: string, store: string, keyService: string
  data: string, secrets: string, everywhere?: boolean, tries?: Record<string, string>, lookTool?: string, github?: string, byHand?: string
}
const STARTED = 'We have just started and are still looking. Try again in two minutes.'
class Stop extends Error { readonly status: number; constructor(status: number, say: string) { super(say); this.status = status } }
const here = new URL('.', import.meta.url)
const files: Record<string, [string, string]> = { '/page.js': ['text/javascript', 'page.js'], '/page.css': ['text/css', 'page.css'], '/hurry.js': ['text/javascript', 'hurry.js'], '/hurry.css': ['text/css', 'hurry.css'] }

export class Approval {
  readonly settings: Settings
  readonly keep: Keep
  readonly passkeys: Passkeys
  readonly visitors: Visitors
  readonly github: GitHub
  readonly around: Around
  readonly desk: Desk
  readonly pave: Pave | undefined
  readonly hurry: Hurry
  #seed: string
  lastRound = 0
  readonly #started = Date.now()

  constructor(settings: Settings, parts: { github: GitHub, seed?: string, pave?: Pave, production?: (a: Approval) => Production, log?: (line: string) => void }) {
    this.settings = settings
    this.#seed = parts.seed ?? ''
    const file = settings.data === ':memory:' ? ':memory:' : `${settings.data}/approval.db`
    this.keep = new Keep(file)
    this.passkeys = new Passkeys(file, settings.address)
    this.visitors = new Visitors(settings.issuer, settings.address)
    this.github = parts.github
    this.pave = parts.pave
    this.hurry = new Hurry({ keep: this.keep, passkeys: this.passkeys, github: this.github, address: settings.address, ...(parts.pave ? { pave: parts.pave } : {}), ...(settings.site ? { site: settings.site } : {}), ...(parts.log ? { log: parts.log } : {}) })
    this.around = new Around({ github: this.github, keep: this.keep, app: settings.app, decide: this.hurry.decide, tries: settings.tries ?? {}, hasKey: account => this.passkeys.keysOf(account).some(k => !k.stand_in) })
    const production = parts.production?.(this)
    this.desk = new Desk({
      github: this.github, keep: this.keep, around: this.around, organisation: settings.organisation, app: settings.app, address: settings.address, everywhere: settings.everywhere === true, tries: settings.tries ?? {}, hurry: this.hurry,
      asker: record => this.keep.record(record)?.asked?.person, ...(production ? { production } : {}), ...(parts.log ? { log: parts.log } : {}),
    })
    Object.assign(this.hurry, { around: this.around, desk: this.desk })
  }

  /** Each invented person gets a passkey of code, marked as one. A real account never does. */
  async standIns(company: Company): Promise<void> {
    if (!this.#seed) return
    for (const team of company.teams.values()) for (const { name } of team.members) {
      if (!team.invented || company.accounts.has(name) || this.hurry.isOut(name) || this.passkeys.keysOf(name, true).length) continue
      const key = new StandInKey(this.#seed, name, new URL(this.settings.address).origin)
      const id = await this.passkeys.addKey(name, key.register(await this.passkeys.askKey(name) as any), true)
      this.passkeys.confirm(id, { account: 'the rehearsal', what: this.passkeys.confirmText(id) })
    }
  }

  async round(quick = false): Promise<void> {
    const { company, real, strangers, unreadable } = await this.around.now()
    // Our check lets in no list that can't be read. So one like that came past us too.
    this.keep.setFact('came past us', JSON.stringify([...strangers, ...unreadable.map(({ repository, path }) => ({ repository, commit: path }))]))
    if (real.length && !this.keep.fact('first key')) this.keep.setFact('first key', new Date().toISOString())
    await this.standIns(company)
    await this.fromPave().catch(() => { /* Pave does not answer. What it asked before still stands here */ })
    await this.desk.round(quick)
    await this.letters()
    await this.hurry.round()
    this.lastRound = Date.now()
  }

  /** What people ask through Pave, and who asked for which run record. */
  async fromPave(): Promise<void> {
    if (!this.pave) return
    const since = this.keep.fact('records since') ?? new Date(Date.now() - 7 * 86_400_000).toISOString(), begun = new Date(Date.now() - 60_000).toISOString()
    const records = await this.pave.call('GET', `/v1/approval/records?since=${encodeURIComponent(since)}`)
    if (records.ok) {
      const said = await records.json() as any, all = Array.isArray(said) ? said : said.records ?? []
      for (const one of all) if (/^[RPE]-\d+$/.test(one?.record)) this.keep.setRecord(one.record, one)
      this.keep.setFact('records since', begun)
    }
    const asks = await this.pave.call('GET', '/v1/approval/asks')
    if (asks.ok) await this.desk.asks(await asks.json() as unknown[])
  }

  /** What Pave has to hear, until it has heard it. */
  async letters(): Promise<void> {
    for (const { record, body } of this.pave ? this.keep.untold() : []) {
      const answer = await this.pave!.call('POST', '/v1/approval/answers', JSON.parse(body)).catch(() => undefined)
      if (answer?.ok || answer?.status === 409) this.keep.told(record, body)
    }
  }

  async handle(q: IncomingMessage, a: ServerResponse): Promise<void> {
    const url = new URL(q.url ?? '/', this.settings.address), wantsPage = q.method === 'GET'
    const send = (status: number, type: string, body: string, more: Record<string, string | string[]> = {}): void => { a.writeHead(status, { ...pageHeaders, 'content-type': `${type}; charset=utf-8`, ...more }).end(body) }
    const go = (to: string, cookie?: string): void => { a.writeHead(303, { ...pageHeaders, location: to, ...(cookie ? { 'set-cookie': cookie } : {}) }).end() }
    let me: string | undefined
    try {
      if (url.pathname === '/favicon.ico') return void a.writeHead(204).end()              // or a browser begins a second sign-in beside the first
      if (url.pathname === '/health') return send(200, 'application/json', JSON.stringify({ ok: Date.now() - Math.max(this.lastRound, this.#started) < 300_000 && !this.github.clock.wrong(), lastRound: this.lastRound ? new Date(this.lastRound).toISOString() : null }))
      if (q.headers.host !== new URL(this.settings.address).host) throw new Stop(421, `This page has one address: ${this.settings.address}`)
      if (wantsPage && files[url.pathname]) return send(200, files[url.pathname]![0], readFileSync(new URL(files[url.pathname]![1], here), 'utf8'))
      if (wantsPage && url.pathname === '/sign-in') { const start = this.visitors.start(url.searchParams.get('to') ?? '/'); return go(start.location, start.cookie) }
      if (wantsPage && url.pathname === '/signed-in') { const back = await this.visitors.back(url.searchParams, q.headers.cookie); return go(back.to, back.cookie) }
      me = this.visitors.who(q.headers.cookie)?.toLowerCase()
      if (!me) { if (wantsPage) return go(`/sign-in?to=${encodeURIComponent(url.pathname)}`); throw new Stop(401, 'Sign in first.') }
      const { company } = await this.around.now()
      if (this.hurry.isOut(me)) throw new Stop(403, 'Security has put you out. Call them: two people can let you in again.')
      if (!known(company, me)) throw new Stop(403, 'You are signed in, but you stand in no team file and in no list of accounts.')
      if (wantsPage) return send(200, 'text/html', await this.#page(url.pathname, me))
      if (q.method !== 'POST') throw new Stop(405, 'This page is read, or answered.')
      if (!this.visitors.fromOurPage(q.headers as any)) throw new Stop(403, 'This did not come from our own page.')
      if (!/^application\/json\b/.test(q.headers['content-type'] ?? '')) throw new Stop(415, 'This page speaks JSON.')
      if ((await this.visitors.stillIn(q.headers.cookie)).toLowerCase() !== me) throw new Stop(401, 'Sign in first.')
      return send(200, 'application/json', JSON.stringify(await this.#answer(url.pathname, me, await body(q))))
    } catch (error) {
      const status = error instanceof Stop ? error.status : error instanceof Refused ? 403 : wantsPage && url.pathname === '/signed-in' ? 400 : /Sign in first|sign-in has ended/.test((error as Error).message) ? 401 : 503
      const ours = status !== 503 || error instanceof Stop
      if (!ours) console.error(`${q.method} ${url.pathname}: ${(error as Error).message}`)
      const say = ours ? (error as Error).message : 'We can\'t look at this right now. It is not you, and nothing is lost. Try again in a minute.'
      if (wantsPage) send(status, 'text/html', wordPage(status === 503 ? 'Not right now' : status === 404 ? 'Nothing here' : 'No', say, me, status === 400 ? { to: '/', says: 'Start again' } : undefined))
      else send(status, 'application/json', JSON.stringify({ say }))
    }
  }

  async #seen(path: string): Promise<Seen> {
    const [, one = '', two] = /^\/requests\/([A-Za-z0-9._-]+)(?:\/([0-9a-f]{40}|\d+)(?![0-9a-f]))?/.exec(path) ?? []
    const known = two ? undefined : this.desk.record(one)
    const seen = known?.request.ask ? await this.desk.askAgain(one) : known ? await this.desk.one(known.request.repository, known.request.number) : two?.length === 40 ? await this.desk.afterwards(one, two) : two ? await this.desk.one(one, Number(two)) : undefined
    if (!seen) throw this.lastRound ? new Stop(404, 'No open request has this name. It may be merged or closed already.') : new Stop(503, STARTED)
    return seen
  }

  async #page(path: string, me: string): Promise<string> {
    const standIn = this.passkeys.keysOf(me, true).some(k => k.stand_in === 1), world = await this.around.now()
    if (path === '/') {
      const open = [...this.desk.open.values()].filter(s => s.state === 'waits'), mine = open.filter(s => !this.desk.mayNot(s, me, standIn))
      return homePage(me, mine, open.filter(s => !mine.includes(s)), [...world.strangers.map(s => `The commit ${s.commit.slice(0, 12)} in ${s.repository} came past us. Until Security has looked at it, the files before it count.`), ...(this.#security(me, standIn, world.company) ? await keyNews(this.settings.byHand) : []), ...world.unreadable.map(u => `${u.path} in ${u.repository} can't be read, or it names somebody twice. The last one without a mistake counts until somebody mends it.`)], this.lastRound === 0)
    }
    if (path === '/keys') {
      const row = (k: any) => ({ id: k.id, account: k.account, made: k.made, confirmed: k.confirmed !== null, standIn: k.stand_in === 1 })
      const waiting = this.#security(me, standIn, world.company) ? this.passkeys.waiting().filter(k => k.account !== me) : []
      return keysPage(me, this.passkeys.keysOf(me, true).map(row), waiting.map(row), world.company.accounts.has(me) || !standIn)
    }
    const hurry = await hurryPage(this.hurry, path, me, standIn, world)
    if (hurry) return hurry
    const seen = await this.#seen(path), before = this.keep.lastYes(seen.request.id, me), refusal = this.desk.mayNot(seen, me, standIn)
    return requestPage(seen, { me, mayNo: this.desk.maySayNo(seen, me, standIn), waitsForPave: false, ...(refusal ? { refusal } : {}), ...(before && before.head !== seen.request.head ? { before: { head: before.head, at: before.at } } : {}) })
  }

  #security = (me: string, standIn: boolean, company: Company): boolean => isSecurity(company, me, standIn)

  async #answer(path: string, me: string, said: any): Promise<object> {
    const { company } = await this.around.now(), key = /^\/keys\/([\w-]{1,200})\/(ask|confirm)$/.exec(path)
    if (path === '/keys/ask') { if (!company.accounts.has(me)) throw new Stop(403, 'No. You are played in a rehearsal, so your passkey is one of code.'); return this.passkeys.askKey(me) }
    if (path === '/keys/add') { await this.passkeys.addKey(me, said); return { say: 'Your new passkey waits. It counts after your old one, or somebody from Security, has confirmed it.' } }
    if (key) {
      const text = this.passkeys.confirmText(key[1]!), of = this.passkeys.waiting().find(k => k.id === key[1])!, standIn = this.passkeys.keysOf(me, true).some(k => k.stand_in === 1)
      if (of.account !== me && ((standIn && of.stand_in !== 1) || !this.#security(me, standIn, company))) throw new Stop(403, 'No. Their own old passkey, or one person from Security, confirms it.')
      if (key[2] === 'ask') return this.passkeys.askYes(me, text)
      this.passkeys.confirm(key[1]!, await this.passkeys.yes(me, said))
      this.around.forget()
      return { say: `From now on this passkey can say yes for ${of.account}.` }
    }
    const hurried = await hurryAnswer(this.hurry, this.passkeys, path, me, said)
    if (hurried) return hurried
    const what = /\/(ask|yes|no)$/.exec(path)?.[1]
    if (!what) throw new Stop(404, 'There is nothing here to answer.')
    const seen = await this.#seen(path), { request } = seen, standIn = this.passkeys.keysOf(me, true).some(k => k.stand_in === 1)
    const changed = 'This has changed since you opened it. Look again.'
    if (what === 'no') {
      if (said.digest !== request.sheet.digest) throw new Stop(409, changed)
      if (!this.desk.maySayNo(seen, me, standIn)) throw new Stop(403, this.desk.mayNot(seen, me, standIn) ?? 'No. You are not one of those we ask.')
      const reason = plain(String(said.reason ?? '').trim(), 300)
      if (reason.length < 3) throw new Stop(400, 'Say in a few words why. They need it to go on.')
      this.keep.answered({ request: request.id, digest: request.sheet.digest, head: request.head, account: me, standIn, answer: 'no', reason }, request.sheet.text, {})
      await this.#settle(request)
      return { say: 'You said no. They read your reason on their pull request.' }
    }
    const refusal = this.desk.mayNot(seen, me, standIn)
    if (what === 'ask') {
      if (said.digest !== request.sheet.digest) throw new Stop(409, changed)
      if (refusal) throw new Stop(403, refusal)
      return this.passkeys.askYes(me, request.sheet.text)
    }
    const yes = await this.passkeys.yes(me, said)
    if (yes.what !== request.sheet.text) throw new Stop(409, changed)
    if (refusal) throw new Stop(403, refusal)
    this.keep.answered({ request: request.id, digest: request.sheet.digest, head: request.head, account: me, standIn: yes.standIn, answer: 'yes', reason: '' }, yes.what, yes.proof)
    const now = await this.#settle(request)
    return { say: now?.state === 'passes' ? 'Yes. It goes on now, and you can close this page.' : `Your yes is kept. ${now?.title ?? ''}`.trim() }
  }

  /** The yes is kept already. When GitHub does not answer now, the next round does the rest. */
  async #settle(request: Seen['request']): Promise<Seen | undefined> {
    try { const seen = request.ask ? await this.desk.askAgain(request.id) : request.afterwards ? await this.desk.afterwards(request.repository, request.head) : await this.desk.one(request.repository, request.number); if (seen) await this.desk.settle(seen); void this.letters(); return seen } catch (error) { console.error(`${request.id}: ${(error as Error).message}`); return undefined }
  }

  listen(): Promise<ReturnType<typeof createServer>> {
    const [host, port] = this.settings.listen.split(':'), server = createServer((q, a) => void this.handle(q, a))
    server.headersTimeout = 10_000; server.requestTimeout = 20_000
    return new Promise(done => server.listen(Number(port), host, () => done(server)))
  }
}

async function body(q: IncomingMessage): Promise<any> {
  let text = ''
  for await (const part of q) { text += part; if (text.length > 65_536) throw new Stop(413, 'This is too long.') }
  try { return JSON.parse(text || '{}') } catch { throw new Stop(400, 'This is no JSON.') }
}

if (import.meta.main) {
  const settings = JSON.parse(readFileSync(process.argv[2] ?? '/etc/pave-approval/settings.json', 'utf8')) as Settings
  const keys = openKeys(settings.keyService, `${settings.secrets}/pave-approval.password`)
  const github = new GitHub({ organisation: settings.organisation, jwt: appJwt(settings.app, signAsApp(keys)), ...(settings.github ? { address: settings.github } : {}) })
  const store = new Registry(settings.store, { user: 'approval', password: readFileSync(`${settings.secrets}/store.password`, 'utf8').trim() })
  const check = proofChecker({ trust: new URL('trusted_root.json', here).pathname, gh: '/opt/gh/bin/gh' })
  const approval = new Approval(settings, {
    github, seed: readFileSync(`${settings.secrets}/stand-in.seed`, 'utf8').trim(), pave: openPave(settings.api, signCall(keys)),
    production: a => production({ github, keep: a.keep, address: settings.address, store, key: inTime(openBao(settings.keyService, 'permit', keys.token), github.clock), check, organisation: settings.organisation, app: settings.app, ...(settings.lookTool ? { lookTool: settings.lookTool } : {}) }),
  })
  await approval.listen()
  console.log(`pave-approval listens on ${settings.listen}`)
  for (let n = 0; ; n++) {
    await approval.round(n % 4 !== 0).catch(error => console.error(`a round did not end: ${error.message}`))
    await new Promise(done => setTimeout(done, 15_000))
  }
}
