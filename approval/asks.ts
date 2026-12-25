// Asks that are no pull request: a look inside, a production secret, one more run of a job, "go on", the end of an app, a version of one of our own tools.
// Pave tells us what somebody asks. Who may say yes, and what exactly they say yes to, is worked out here.
import { appNamed, known, type Company } from './company.ts'
import type { Request } from './requests.ts'
import { type Fact, makeSheet, plain } from './sheet.ts'
import { type VersionAsk, versionFacts, versionProblems } from './tool.ts'
import { full } from './words.ts'

export type Ask = { record: string, kind: string, app: string, team?: string, person: string, text: string, environment?: string, minutes?: number, secret?: string, sealed?: string }

const NAME = /^[a-z0-9][a-z0-9-]{0,62}$/
/** Who agrees, as the table in design.md says it. A look outside production needs nobody else. For a tool it is the word for its own team: an approver of Platform or of Security who did not ask. */
export const WHO: Record<string, string[]> = { look: ['other'], secret: ['other'], run: ['other'], 'go-on': ['go on'], retire: ['lost:all of it'], version: ['platform'] }
const HEADING: Record<string, (a: Ask) => string> = {
  look: a => `Let ${full(a.person)} look into ${a.app} in ${a.environment}`, secret: a => `Set a secret of ${a.app} in ${a.environment}`, run: a => `Run a job of ${a.app} once more`,
  'go-on': a => `Let the release of ${a.app} go on`, retire: a => `End ${a.app} for good, with everything in it`,
  version: a => `Bring out ${a.app} ${(a as VersionAsk).version}`,
}

/** Undefined: this is no ask that we know, and nobody can say yes to it. */
export function askRequest(raw: any, company: Company): Request | undefined {
  if (!/^R-\d{1,9}$/.test(raw?.record) || !WHO[raw.kind] || !NAME.test(raw.app ?? '') || !NAME.test(raw.person ?? '')) return undefined
  // Whoever writes the name of a repository means the app that lives in it. A person reads and signs the name of the app. A tool is its repository.
  const app = appNamed(company, raw.app), ask: Ask = { ...raw, app: app?.app ?? raw.app }, repository = app?.repository ?? ask.app, team = company.repositories.get(repository), problems: string[] = []
  if (!team) problems.push(`${ask.app} does not stand in the list of repositories`)
  if (!known(company, ask.person)) problems.push(`Nobody here is called ${ask.person}`)
  const needsPlace = ask.kind === 'look' || ask.kind === 'secret'
  if (needsPlace && !['development', 'staging', 'production'].includes(ask.environment ?? '')) problems.push('It does not say where')
  if (ask.kind === 'look' && !(Number(ask.minutes) > 0 && Number(ask.minutes) <= 60)) problems.push('A look ends after 60 minutes at most')
  if (ask.kind === 'secret' && !(/^[a-z0-9-]{1,63}\/[A-Z][A-Z0-9_]{0,62}$/.test(ask.secret ?? '') && /^sha256:[0-9a-f]{64}$/.test(ask.sealed ?? ''))) problems.push('It does not say which secret, or not what was sealed')
  const version = ask.kind === 'version'
  if (version) problems.push(...versionProblems(ask, team))
  const facts: Fact[] = [
    { label: version ? 'Tool' : 'App', value: `${ask.app}, team ${team ?? 'nobody'}` }, { label: 'Who asks', value: full(ask.person) }, ...(ask.environment ? [{ label: 'Where', value: ask.environment }] : []),
    ...(ask.kind === 'look' ? [{ label: 'How long', value: `${Number(ask.minutes)} minutes from the yes on, then it ends by itself` }, { label: 'What it opens', value: 'Our tool beside one copy of the app: health, memory, connections, names of files, settings without the secret ones. No shell, and no way into the database, so its password stays as it is' }] : []),
    ...(ask.kind === 'secret' ? [{ label: 'Secret', value: String(ask.secret) }, { label: 'First 16 letters', value: String(ask.sealed).slice(7, 23) }, { label: 'Sealed value', value: String(ask.sealed) }] : []),
    ...(version ? versionFacts(ask) : []),
    { label: 'In Pave\'s words', value: ask.text }, { label: 'Run record', value: ask.record },
  ]
  return {
    id: ask.record, repository, number: 0, head: ask.record, start: '', url: '', opener: 'pave', theirs: { title: '', text: '' }, record: ask.record, ask,
    change: { repository, files: [], writers: [ask.person], asks: ask.kind === 'look' && ask.environment !== 'production' ? [] : version && team === 'security' ? ['security'] : WHO[ask.kind]!, problems }, sheet: makeSheet(plain(HEADING[ask.kind]!(ask), 160), facts, version && !problems.length ? (ask as VersionAsk).changes : []),
  }
}
