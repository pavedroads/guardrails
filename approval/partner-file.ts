// What a change in partners/NAME.yaml allows, in whole sentences. Whoever wrote the file wrote the names in it too. So only what looks like a name comes into a sentence of ours.
import { readFile } from './app-file.ts'
import type { File } from './table.ts'
import { list } from './words.ts'

const NAME = /^(agent\/)?[a-z0-9-]{1,60}$/, HOST = /^[a-z0-9.-]{4,253}$/, DAY = /^\d{4}-\d{2}-\d{2}$/
const all = (names: unknown, like: RegExp): boolean => Array.isArray(names) && names.length > 0 && names.every(n => typeof n === 'string' && like.test(n))
const isWay = (way: any): boolean => all(way?.sends, NAME) && DAY.test(way.ends) && Object.keys(way).every(k => ['sends', 'ends', 'record'].includes(k))

/** Each name that has another value than before: the name, what stood there, and what stands there now. */
function changed(before: unknown, after: unknown): [string, any, any][] {
  const was = new Map(Object.entries(before ?? {})), is = new Map(Object.entries(after ?? {}))
  return [...new Set([...was.keys(), ...is.keys()])].filter(n => JSON.stringify(was.get(n)) !== JSON.stringify(is.get(n))).map(n => [n, was.get(n), is.get(n)])
}
const calls = (file: any): object => Object.fromEntries([file?.calls ?? []].flat().map(app => [app, true]))

/** `partner`: who it is, and in quotation marks what the file says that they do for us. `says`: who may call whom from now on, with which data, until when and where. Undefined: this is no file of a partner. */
export function partnerFile({ path, before, after }: File): { partner: string, says: string[] } | undefined {
  const [, name] = /^partners\/([a-z0-9-]+)\.yaml$/.exec(path) ?? [], was = readFile(before), is = readFile(after), says: string[] = []
  if (!name || (before ?? after) === undefined) return undefined
  let odd = after !== undefined && !is
  const say = (fits: boolean, sentence: () => string): void => { if (fits) says.push(sentence()); else odd = true }
  if (!odd) {
    for (const [app, old, now] of changed(was?.openTo, is?.openTo)) say(NAME.test(app) && [old, now].every(way => !way || isWay(way)), () => {
      if (!now) return `${app} may not call ${name} any more`
      const same = old && old.ends === now.ends && String(old.sends) === String(now.sends)
      return `${app} may call ${name} until ${now.ends}. What leaves us: ${list(now.sends, 'and')}. ${!old ? 'This way is new' : same ? `It may do that already${old.record === now.record ? '' : ': only the number of the run record is new'}` : `Until now: ${list(old.sends, 'and')}, until ${old.ends}`}`
    })
    for (const [app, , now] of changed(calls(was), calls(is))) say(NAME.test(app), () => now ? `${name} may call ${app}. This way is new` : `${name} may not call ${app} any more`)
    for (const [where, old, now] of changed(was?.addresses, is?.addresses)) say(/^[a-z]+$/.test(where) && [old, now].every(hosts => !hosts || all(hosts, HOST)), () =>
      now ? `In ${where}, calls to ${name} go to ${list(now, 'and')}${old ? `. Until now: ${list(old, 'and')}` : ''}` : `In ${where}, no call goes to ${name} any more`)
  }
  if (odd) says.push(`Something in ${path} can't be said in words here. Read each line below`)
  const { purpose } = is ?? was ?? {}
  return { partner: purpose ? `${name}: "${String(purpose).replaceAll('"', "'")}"` : name, says }
}
