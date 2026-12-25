// What a change in app.yaml means. It reads the lines, not the file: a door to the outside is found wherever it stands.
import { parse } from 'yaml'

const TIER = ['low', 'standard', 'critical'], DATA = ['public', 'internal', 'confidential']
const MINUTES: Record<string, number> = { ms: 1 / 60000, s: 1 / 60, minute: 1, hour: 60, day: 1440, month: 43200, year: 525600 }
const time = (text: unknown): number => { const m = /^(\d+(?:\.\d+)?) (ms|s|minute|hour|day|month|year)s?$/.exec(String(text ?? '')); return m ? Number(m[1]) * MINUTES[m[2]!]! : 0 }

/** One fact on each line: `components api openTo public: [pay]`. A list of names becomes one fact for each name. */
export function facts(thing: any, at = ''): Map<string, string> {
  const out = new Map<string, string>()
  const put = (key: string, given: any) => {
    const name = at ? `${at} ${key}` : key, value = typeof given === 'string' && /(^| )(calls|openTo)$/.test(name) ? [given] : given
    if (Array.isArray(value) && /(^| )(calls|uses|secrets|openTo)$/.test(name)) for (const one of value) out.set(`${name} ${one}`, name.endsWith('openTo') ? 'see' : 'yes')
    else if (Array.isArray(value)) out.set(name, `[${value.join(', ')}]`)
    else if (value && typeof value === 'object') for (const [k, v] of facts(value, name)) out.set(k, v)
    else out.set(name, String(value))
  }
  for (const [key, value] of Object.entries(thing ?? {})) put(key, value)
  return out
}

export type Line = { fact: string, was?: string, is?: string }
export function difference(before: any, after: any): Line[] {
  const a = facts(before), b = facts(after)
  return [...new Set([...a.keys(), ...b.keys()])].filter(k => a.get(k) !== b.get(k)).map(fact => ({ fact, was: a.get(fact), is: b.get(fact) }))
}

const actions = (text: string | undefined): string[] => (text ?? '').replace(/^\[|\]$/g, '').split(', ').filter(Boolean)

/** Which of these lines need one person from Security: they let somebody from outside in, lower a guard, or leave the path. */
export function forSecurity(line: Line): string | undefined {
  const [part, name, key, ...rest] = line.fact.split(' '), who = rest.join(' ')
  if (part === 'components' && key === 'openTo' && /^(public|agents|partner\/.+)$/.test(who)) {
    const more = actions(line.is).filter(a => !actions(line.was).includes(a))
    if (more.length) return `opens ${name} to ${who} (${more.join(', ')})`
  }
  if (part === 'components' && key === 'type' && line.is === 'custom') return `${name} leaves the path`
  for (const [word, order] of [['tier', TIER], ['data', DATA]] as const)
    if (line.fact === word && line.was !== undefined && order.indexOf(line.is ?? '') < order.indexOf(line.was)) return `${word} goes down to ${line.is ?? 'nothing'}`
  if (part === 'resources' && key === 'keep' && line.was !== undefined && time(line.is) < time(line.was)) return `${name} is kept for less time`
  return undefined
}

/** What goes outside now and did not before: a door for outsiders, or a call to a real partner. An app for practice does neither without Security. */
export function toOutside(before: string | undefined, after: string | undefined): string[] {
  return difference(readFile(before), readFile(after)).flatMap(line => {
    const [part, name, key, who = ''] = line.fact.split(' ')
    if (part === 'components' && key === 'calls' && who.startsWith('partner/') && line.is) return [`lets ${name} call ${who}`]
    const opens = part === 'components' && key === 'openTo' ? forSecurity(line) : undefined
    return opens ? [opens] : []
  })
}

/** A file that can't be read counts as empty, so everything after it is new. */
export const readFile = (text: string | undefined): any => { try { return text ? parse(text) ?? undefined : undefined } catch { return undefined } }

export type AppChange = { security: string[], rest: boolean, lost: string[], forGood: string[] }

export function appChange(before: string | undefined, after: string | undefined): AppChange {
  const old = readFile(before), now = readFile(after)
  const out: AppChange = { security: [], rest: false, lost: [], forGood: [] }
  for (const line of difference(old, now)) {
    const [part, name] = line.fact.split(' '), gone = part === 'resources' && !now?.resources?.[name!]
    const why = gone ? undefined : forSecurity(line)
    if (why) out.security.push(why); else out.rest = true
  }
  for (const [name, was] of Object.entries<any>(old?.resources ?? {})) if (!now?.resources?.[name] && was?.type !== 'topic') out.lost.push(name)
  for (const part of ['components', 'resources']) for (const [name, was] of Object.entries<any>(old?.[part] ?? {}))
    if (now?.[part]?.[name] && now[part][name].type !== was.type) out.forGood.push(`${name} was a ${was.type}. A type is for good.`)
  // The same text in another order, or a comment: a colleague reads it like any other line.
  if (!out.security.length && before !== after) out.rest = true
  return out
}
