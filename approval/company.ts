// Who is who, from the files on main of `org`. No network in here.
import { parse } from 'yaml'
import { full } from './words.ts'

export type Member = { name: string, role: string, away: boolean, until?: string, playedBy?: string }
export type Team = { name: string, lead?: string, buddy?: string, invented: boolean, members: Member[] }
export type Company = {
  teams: Map<string, Team>
  accounts: Map<string, string>            // a real account, and the person behind it
  owners: string[]                         // the people behind the owners in strong-accounts.yaml
  repositories: Map<string, string>        // a repository, and its team
  rota: Map<string, { first: string, second: string }>
}

const small = (value: unknown): string => String(value ?? '').toLowerCase()
/** The names in a list or in a team, in small letters. The same name twice is no list that anybody can follow. */
const once = (list: unknown): [string, any][] => {
  const all = Object.entries<any>((list ?? {}) as object).map(([name, line]) => [small(name), line] as [string, any])
  if (new Set(all.map(([name]) => name)).size < all.length) throw new Error('One name stands there twice')
  return all
}
/** The lines of one list. One that can't be read has none: it gives nobody a right, and stops only itself. */
const lines = (text: string | undefined): [string, any][] => { try { return once(text ? parse(text) : {}) } catch { return [] } }

/** Can everybody read this file of `org` or `guardrails`, and does it name everybody once? */
export function readable(path: string, text: string): boolean {
  try {
    const file = parse(text)
    if (/^teams\//.test(path)) return readTeam(text) !== undefined
    return file === null || (typeof file === 'object' && Array.isArray(file) === (path === 'blocked.yaml') && once(file) !== undefined)
  } catch { return false }
}
/** Names that stand twice in a list or a team file of `org`. */
export function twiceIn(path: string, text: string | undefined): string[] {
  let file: any
  try { file = parse(text ?? '') } catch { return [] }                      // that is a trouble of its own
  const names = Object.keys((/^teams\//.test(path) ? file?.members : file) ?? {}).map(small)
  return Array.isArray(file) ? [] : [...new Set(names.filter((name, n) => names.indexOf(name) !== n))]
}

export function readTeam(text: string | undefined, today = new Date().toISOString().slice(0, 10)): Team | undefined {
  const file = text ? parse(text) : undefined
  if (!file?.name || typeof file.members !== 'object' || !file.members) return undefined
  return {
    name: small(file.name), ...(file.lead ? { lead: small(file.lead) } : {}), buddy: file.buddy && small(file.buddy), invented: file.invented === true,
    members: once(file.members).map(([name, line]) => {
      const { role, away, playedBy } = typeof line === 'object' && line ? line : { role: line } as any
      const until = away === undefined ? undefined : String(away).slice(0, 10)
      return { name: small(name), role: small(role), away: until !== undefined && until > today, ...(until ? { until } : {}), ...(playedBy ? { playedBy: small(playedBy) } : {}) }
    }),
  }
}

export function readCompany(files: Map<string, string>, now = new Date()): Company {
  const today = now.toISOString().slice(0, 10)
  const accounts = new Map(lines(files.get('accounts.yaml')).map(([name, line]) => [name, small(line?.person ?? name)]))
  const teams = new Map<string, Team>()
  for (const [path, text] of files) {
    if (!/^teams\/[a-z0-9-]+\.yaml$/.test(path)) continue
    try {
      const team = readTeam(text, today)
      if (team && `teams/${team.name}.yaml` === path) teams.set(team.name, team)
    } catch { /* the same for a team file */ }
  }
  const owners = Object.values<any>(new Map(lines(files.get('strong-accounts.yaml'))).get('github') ?? {}).map(small).filter(name => accounts.has(name)).map(name => accounts.get(name)!)
  return {
    accounts, teams, owners: [...new Set(owners)],
    // Who owns these two can't depend on a file that somebody wants to change.
    repositories: new Map([...lines(files.get('repositories.yaml')).map(([name, line]) => [name, small(line?.team ?? line)] as const), ['org', 'security'], ['guardrails', 'security']]),
    rota: new Map(lines(files.get('rota.yaml')).map(([from, week]) => [String(from).slice(0, 10), { first: small(week?.first ?? week), second: small(week?.second) }])),
  }
}

export const personOf = (c: Company, account: string): string => c.accounts.get(account) ?? account

const plays = (c: Company, account: string, name: string): boolean =>
  c.accounts.has(account) && [...c.teams.values()].some(t => t.members.some(m => m.name === name && m.playedBy !== undefined && personOf(c, m.playedBy) === personOf(c, account)))

/** People are counted, never accounts: two accounts of one person, and an invented person and whoever plays them, are one. */
export const same = (c: Company, a: string, b: string): boolean => personOf(c, a) === personOf(c, b) || plays(c, a, b) || plays(c, b, a)

/** Does a yes of this account count as one of this person? A stand-in key speaks for its own name only. */
export const speaksFor = (c: Company, account: string, standIn: boolean, name: string): boolean =>
  standIn ? account === name && !c.accounts.has(account) : c.accounts.has(account) && (personOf(c, account) === name || plays(c, account, name))

/** Whoever stands in a team file goes by their first name, as on the slides. Any other account keeps its name as GitHub writes it. */
export const shortName = (c: Company, name: string): string => [...c.teams.values()].some(t => t.members.some(m => m.name === name)) ? full(name).split(' ')[0]! : name

export const known = (c: Company, account: string): boolean => c.accounts.has(account) || [...c.teams.values()].some(t => t.members.some(m => m.name === account))

/** One of Security who is a real person, or an invented one for what belongs to invented people. */
export const isSecurity = (c: Company, me: string, standIn: boolean): boolean =>
  [...c.teams.get('security')?.members ?? []].some(m => m.role === 'security' && !m.away && m.name === me) || (c.accounts.has(me) && !standIn && c.teams.get('security')?.invented === true && c.owners.includes(c.accounts.get(me)!))

/** Real people: the owners, and everybody in a team that is not invented. Whoever never made a key here counts as nobody. */
export function realPeople(c: Company, hasKey: (person: string) => boolean): string[] {
  const names = [...c.teams.values()].filter(t => !t.invented).flatMap(t => t.members.map(m => personOf(c, m.name)))
  return [...new Set([...c.owners, ...names])].filter(hasKey).sort()
}

/** The same company with real people only. While Platform and Security are invented, the owners stand in both. */
export function realCompany(c: Company, real: string[]): Company {
  const teams = [...c.teams.values()].map(t => ({
    ...t, invented: false,
    members: !t.invented ? t.members.filter(m => real.includes(personOf(c, m.name))).map(m => ({ ...m, name: personOf(c, m.name) }))
      : ['platform', 'security'].includes(t.name) ? c.owners.filter(o => real.includes(o)).map(name => ({ name, role: t.name, away: false })) : [],
  }))
  return { ...c, teams: new Map(teams.map(t => [t.name, t])) }
}
