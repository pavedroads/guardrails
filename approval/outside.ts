// The check from outside, once a minute. It is no part of Pave and no part of the clusters: when they are silent, that is an alarm too.
// It opens our pages, reads which alarms ring, asks whether figures and Pave's heartbeat still arrive, and how each timed run ended. Each trouble is one issue.
//   node outside.ts          looks, and opens or ends alarms
//   node outside.ts dry      looks, and only prints what it would do
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { parse } from 'yaml'
import { type Company, readCompany } from './company.ts'
import { flat, quiet } from './desk.ts'
import { appJwt, GitHub, type Rights } from './github.ts'
import { openKeys, signAsApp } from './keys.ts'
import { clock } from './page.ts'
import { full, list } from './words.ts'

export type Trouble = {
  key: string                                 // the same trouble always has the same key
  word: string                                // its page: https://pavedroads.dev/alarms/<word>/
  says: string
  repository: string
  tier: 'critical' | 'standard' | 'low'       // critical day and night, standard in working hours, low in the morning
  security?: true                             // then the public text says only where to look
}
export type Timed = { repository: string, file: string, hours: number }
export type Look = { site: string, approve: string, mine: string, store: string, clusters: string[], timed: Timed[], at: (name: string) => string }
type Row = { key: string, repository: string, number: number, since: string, last: string, ended: string | null }

const RIGHTS: Rights = { issues: 'write' }, US = 'pavedroads-pave-approval[bot]', PAGES = 2, SILENT = 5 * 60_000, OVER = 5 * 60_000

export class Outside {
  readonly db: DatabaseSync
  readonly #o: { github: GitHub, look: Look, past?: () => { repository: string, commit: string }[], now: () => Date, dry?: boolean, log: (line: string) => void }
  constructor(file: string, options: { github: GitHub, look: Look, past?: () => { repository: string, commit: string }[], now?: () => Date, dry?: boolean, log?: (line: string) => void }) {
    this.db = new DatabaseSync(file)
    this.db.exec(`CREATE TABLE IF NOT EXISTS troubles (key TEXT PRIMARY KEY, repository TEXT NOT NULL, number INTEGER NOT NULL, since TEXT NOT NULL, last TEXT NOT NULL, ended TEXT) STRICT;
      CREATE TABLE IF NOT EXISTS notes (name TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;`)
    this.#o = { now: () => new Date(), log: console.log, ...options }
  }
  #note(name: string): string | undefined { return (this.db.prepare('SELECT value FROM notes WHERE name = ?').get(name) as any)?.value }
  #setNote(name: string, value: string) { this.db.prepare('INSERT OR REPLACE INTO notes VALUES (?, ?)').run(name, value) }

  async run(): Promise<Trouble[]> {
    const company = await this.#company(), all: Trouble[] = [], { log } = this.#o
    for (const part of [() => this.#pages(company), () => this.#alerts(company), () => this.#heartbeat(), () => this.#timed(), () => this.#past()])
      try { all.push(...await part()) } catch (error) { log(`one part of the look did not end: ${(error as Error).message}`) }
    for (const trouble of all) try { await this.#open(trouble, company) } catch (error) { log(`${trouble.key}: ${(error as Error).message}`) }
    try { await this.#over(all) } catch (error) { log(`${(error as Error).message}`) }
    return all
  }

  async #company(): Promise<Company | undefined> {
    const { github } = this.#o, files = new Map<string, string>()
    try {
      for (const path of ['accounts.yaml', 'repositories.yaml', 'rota.yaml', 'teams/security.yaml', 'teams/platform.yaml']) { const text = await github.file('org', path, 'main'); if (text !== undefined) files.set(path, text) }
      return readCompany(files, this.#o.now())
    } catch { return undefined }
  }

  /** Does it answer? Undefined: yes. */
  async #answers(address: string, fine: (status: number, text: string) => boolean): Promise<string | undefined> {
    try {
      const answer = await fetch(address, { redirect: 'manual', signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'pavedroads' } }), text = await answer.text()
      return fine(answer.status, text) ? undefined : answer.ok ? 'it answers, and does nothing' : `it answers ${answer.status}`
    } catch (error) { return (error as Error).name === 'TimeoutError' ? 'it does not answer within 10 seconds' : 'nobody answers there' }
  }

  async #pages(company?: Company): Promise<Trouble[]> {
    const { look, github } = this.#o, open = (s: number): boolean => s < 400, out: Trouble[] = []
    const pages: [string, string, (s: number, t: string) => boolean, string, 'critical' | 'standard'][] = [
      ['the portal', look.at('portal'), open, 'clusters', 'standard'], ['the sign-in', `${look.at('login')}/realms/pavedroads/.well-known/openid-configuration`, open, 'clusters', 'critical'],
      ["Pave's API", `${look.at('api')}/health`, open, 'clusters', 'critical'], ['the page for a yes', `${look.mine}/health`, (s, t) => s === 200 && t.includes('"ok":true'), 'guardrails', 'critical'],
      ['our store of images', `${look.store}/v2/`, s => s === 200 || s === 401, 'clusters', 'critical'],
    ]
    const { json } = await github.get('deployments', 'git/trees/main?recursive=1', { missing: true })
    for (const { path } of json?.tree ?? []) {
      const app = /^apps\/([a-z0-9-]+)\/production\.yaml$/.exec(path)?.[1], cell = app && parse(await github.file('deployments', path, 'main') ?? '{}')
      if (!app || cell.paused || !Object.values<any>(cell.components ?? {}).some(c => /^(api|web)\b/.test(String(c.type)) && (Array.isArray(c.openTo) ? c.openTo : Object.keys(c.openTo ?? {})).includes('public'))) continue
      pages.push([`${app} in production`, `${look.at(`${app}.production`)}/health`, open, company?.repositories.has(app) ? app : 'clusters', cell.tier === 'critical' ? 'critical' : 'standard'])
    }
    for (const [name, address, fine, repository, tier] of pages) {
      const why = await this.#answers(address, fine), note = `page ${name}`, times = why ? Number(this.#note(note) ?? 0) + 1 : 0
      this.#setNote(note, String(times))
      if (why && times >= PAGES) out.push({ key: `page-does-not-open ${name}`, word: 'page-does-not-open', says: `Seen from outside, ${name} does not open: ${why}.`, repository, tier })
    }
    return out
  }

  async #alerts(company?: Company): Promise<Trouble[]> {
    const { look } = this.#o, none = (which: string, why: string): Trouble => ({ key: `no-figures ${which}`, word: 'no-figures', says: `No figures arrive from ${which}: ${why}. Until they do, the other alarms there are blind.`, repository: 'clusters', tier: which === 'nonprod' ? 'standard' : 'critical' })
    let all: any[]
    try {
      const answer = await fetch(`${look.at('metrics')}/api/v1/alerts`, { signal: AbortSignal.timeout(10_000) })
      if (!answer.ok) throw new Error(`it answers ${answer.status}`)
      all = ((await answer.json()) as any).data.alerts.filter((a: any) => a.state === 'firing')
    } catch (error) {
      const times = Number(this.#note('alerts') ?? 0) + 1
      this.#setNote('alerts', String(times))
      return times >= PAGES ? [none('the monitoring', (error as Error).message === 'fetch failed' ? 'nobody answers there' : (error as Error).message)] : []
    }
    this.#setNote('alerts', '0')
    const arrive = new Set(all.filter(a => a.labels.alertname === 'FiguresArrive').map(a => a.labels.cluster))
    const out = look.clusters.filter(c => !arrive.has(c)).map(c => none(c, 'the sign that rings all the time is missing'))
    for (const { labels, annotations } of all) {
      if (labels.alertname === 'FiguresArrive' || !/^[a-z-]{3,60}$/.test(labels.alarm ?? '')) continue
      const app = labels.app && company?.repositories.has(labels.app) ? String(labels.app) : undefined, what = labels.component ?? labels.app ?? labels.part ?? labels.cluster ?? ''
      out.push({
        key: [labels.alarm, labels.cluster, labels.environment, labels.app, labels.component ?? labels.part].filter(Boolean).join(' '), word: labels.alarm, says: String(annotations?.says ?? `${what}: ${labels.alertname}`),
        repository: app ?? 'clusters', tier: ['critical', 'low'].includes(labels.tier) ? labels.tier : 'standard', ...(labels.to === 'security' ? { security: true as const } : {}),
      })
    }
    return out
  }

  /** Pave says when each of its loops did something last. */
  async #heartbeat(): Promise<Trouble[]> {
    const silent = (says: string): Trouble[] => {
      const times = Number(this.#note('heartbeat') ?? 0) + 1
      this.#setNote('heartbeat', String(times))
      return times >= PAGES ? [{ key: 'pave-is-silent', word: 'pave-is-silent', says, repository: 'clusters', tier: 'critical' }] : []
    }
    let said: Record<string, string>
    try {
      const answer = await fetch(`${this.#o.look.at('api')}/v1/heartbeat`, { signal: AbortSignal.timeout(10_000) })
      if (!answer.ok) return silent(`Pave does not say that it is alive: it answers ${answer.status}.`)
      said = await answer.json() as Record<string, string>
    } catch { return silent('Pave does not answer.') }
    const late = Object.entries(said).filter(([, at]) => typeof at === 'string' && this.#o.now().getTime() - Date.parse(at) > SILENT).map(([name]) => name)
    if (late.length) return silent(`A part of Pave stands still: ${late.join(', ')}.`)
    this.#setNote('heartbeat', '0')
    return []
  }

  /** Once an hour: how did each timed run end, and did it run at all? */
  async #timed(): Promise<Trouble[]> {
    const { github, look, now } = this.#o, had = this.#note('timed at')
    if (had && now().getTime() - Date.parse(had) < 3_600_000) return JSON.parse(this.#note('timed') ?? '[]')
    const out: Trouble[] = []
    for (const { repository, file, hours } of look.timed) {
      const { status, json } = await github.get(repository, `actions/workflows/${file}/runs?per_page=10`, { missing: true })
      const last = status === 200 ? json.workflow_runs.find((r: any) => ['schedule', 'repository_dispatch', 'push'].includes(r.event) && r.status === 'completed') : undefined
      const trouble = (says: string): void => { out.push({ key: `timed-run-missing ${repository} ${file}`, word: 'timed-run-missing', says, repository, tier: 'standard' }) }
      if (!last) trouble(`The timed run ${file} has never ended.`)
      else if (last.conclusion !== 'success') trouble(`The timed run ${file} ended as "${last.conclusion}" at ${clock(last.updated_at)}.`)
      else if (now().getTime() - Date.parse(last.updated_at) > (hours * 2 + 1) * 3_600_000) trouble(`The timed run ${file} ran last at ${clock(last.updated_at)}, and it is due every ${hours === 1 ? 'hour' : `${hours} hours`}.`)
    }
    this.#setNote('timed at', now().toISOString()); this.#setNote('timed', JSON.stringify(out))
    return out
  }

  /** What the page for a yes has seen in `org` and `guardrails` that did not come through it. */
  async #past(): Promise<Trouble[]> {
    return (this.#o.past?.() ?? []).map(({ repository, commit }) => ({ key: `commit-came-past-us ${repository} ${commit}`, word: 'commit-came-past-us', says: '', repository, tier: 'critical' as const, security: true as const }))
  }

  /** Critical at once. The rest when somebody works: from Monday to Friday, 8 to 18 hours UTC. */
  #now(tier: Trouble['tier']): boolean {
    const d = this.#o.now(), day = d.getUTCDay(), hour = d.getUTCHours()
    return tier === 'critical' || (day > 0 && day < 6 && hour >= 8 && hour < 18)
  }

  async #open(trouble: Trouble, company?: Company): Promise<void> {
    const { github, now, dry, log } = this.#o, at = now().toISOString(), had = this.db.prepare('SELECT * FROM troubles WHERE key = ?').get(trouble.key) as Row | undefined
    if (had) {
      if (dry) return
      const { json } = await github.get(had.repository, `issues/${had.number}`, { missing: true, rights: RIGHTS })
      // Somebody closed it, or it was over: the trouble is there again, so the same issue is.
      if (json?.state === 'closed') await github.send('PATCH', had.repository, `issues/${had.number}`, { state: 'open' }, RIGHTS)
      if (json?.state === 'closed' || had.ended) await github.send('POST', had.repository, `issues/${had.number}/comments`, { body: `It goes on at ${clock(at)}.` }, RIGHTS)
      if (json?.number) { this.db.prepare('UPDATE troubles SET last = ?, ended = NULL WHERE key = ?').run(at, trouble.key); return }
    }
    if (!this.#now(trouble.tier)) return
    const { title, body, assignees } = this.text(trouble, company)
    if (dry) return log(`would open in ${trouble.repository}: ${title}`)
    const number = await this.#find(trouble) ?? (await github.send('POST', trouble.repository, 'issues', { title, body, labels: ['alarm'], ...(assignees.length ? { assignees } : {}) }, RIGHTS)).number
    this.db.prepare('INSERT OR REPLACE INTO troubles VALUES (?, ?, ?, ?, ?, NULL)').run(trouble.key, trouble.repository, number, at, at)
    log(`alarm ${trouble.key}: ${trouble.repository}/${number}`)
  }

  /** An open alarm of our own that this machine has forgotten. An issue of anybody else is none, whatever it says. */
  async #find(trouble: Trouble): Promise<number | undefined> {
    const all = await this.#o.github.all(trouble.repository, 'issues?state=open&labels=alarm', { rights: RIGHTS })
    return all.find(i => i.user?.login === US && String(i.body).includes(mark(trouble)))?.number
  }

  text(trouble: Trouble, company?: Company): { title: string, body: string, assignees: string[] } {
    const { look, now } = this.#o, today = now().toISOString().slice(0, 10), week = [...company?.rota ?? []].filter(([from]) => from <= today).sort(([a], [b]) => a < b ? 1 : -1)[0]?.[1]
    const people = trouble.security ? (company?.teams.get('security')?.members ?? []).filter(m => m.role === 'security' && !m.away).map(m => m.name) : [week?.first, week?.second].filter((n): n is string => Boolean(n))
    // A name with an at sign rings a bell at GitHub, and there an invented name can belong to a stranger.
    const real = people.filter(p => company?.accounts.has(p)), named = people.map(p => real.includes(p) ? `@${p}` : quiet(full(p)))
    const who = !named.length ? 'Nobody stands in the list of who is on call. Whoever reads this first, takes it.' : trouble.security ? `For Security: ${list(named, 'or')}.` : `On call: ${named.join(', then ')}.`
    const says = trouble.security ? `Something for Security to look at. It is told behind our sign-in only: ${look.approve}` : quiet(trouble.says)
    return {
      title: trouble.security ? 'Alarm: something for Security' : `Alarm: ${flat(trouble.says).replace(/\.$/, '')}`.slice(0, 200), assignees: real,
      body: `${says}\n\n${who}\nSince ${clock(now().toISOString())}. What to do: ${look.site}/alarms/${trouble.word}/\n\nThis opens again as long as the trouble goes on. When it is over, somebody closes it.\n\n${mark(trouble)}`,
    }
  }

  async #over(all: Trouble[]): Promise<void> {
    const { github, now, dry, log } = this.#o, at = now()
    for (const row of this.db.prepare('SELECT * FROM troubles WHERE ended IS NULL').all() as Row[]) {
      if (all.some(t => t.key === row.key) || at.getTime() - Date.parse(row.last) < OVER || dry) continue
      await github.send('POST', row.repository, `issues/${row.number}/comments`, { body: `It has been over since ${clock(row.last)}. Somebody can close this, and write down what helped.` }, RIGHTS)
      this.db.prepare('UPDATE troubles SET ended = ? WHERE key = ?').run(at.toISOString(), row.key)
      log(`over: ${row.key}`)
    }
  }
}
const mark = (trouble: Trouble): string => `<!-- pave-outside ${trouble.security ? `security ${trouble.word}` : trouble.key.replace(/[^\w ./-]/g, '')} -->`

/** The runs that nobody starts by hand, and how often they are due. */
export const TIMED: Timed[] = [{ repository: 'org', file: 'people.yml', hours: 1 }, { repository: 'org', file: 'settings.yml', hours: 1 }, { repository: 'porthos', file: 'look.yml', hours: 24 }]

if (import.meta.main) {
  const settings = JSON.parse(readFileSync('/etc/pave-approval/settings.json', 'utf8')), keys = openKeys(settings.keyService, `${settings.secrets}/pave-approval.password`)
  const github = new GitHub({ organisation: settings.organisation, jwt: appJwt(settings.app, signAsApp(keys)) }), domain = new URL(settings.address).host.replace(/^approve\./, '')
  const past = (): { repository: string, commit: string }[] => {
    const db = new DatabaseSync(`${settings.data}/approval.db`, { readOnly: true })
    try { return JSON.parse((db.prepare("SELECT value FROM facts WHERE name = 'came past us'").get() as any)?.value ?? '[]') } finally { db.close() }
  }
  const outside = new Outside(`${settings.data}/outside.db`, {
    github, past, dry: process.argv[2] === 'dry',
    look: { site: settings.site, approve: settings.address, mine: `http://127.0.0.1:${settings.listen.split(':')[1]}`, store: settings.store, clusters: ['platform', 'nonprod', 'production'], timed: TIMED, at: name => `http://${name}.${domain}` },
  })
  const all = await outside.run()
  if (all.length) console.log(`${all.length} ${all.length === 1 ? 'trouble' : 'troubles'}: ${all.map(t => t.key).join('; ')}`)
}
