// What has to be true for the files in this repository. Each problem is one sentence with its file, so whoever wrote it can mend it at once.
import { parse } from 'yaml'

export type Files = Map<string, string>       // path, text

const PLACES = ['pull-request', 'staging', 'release', 'start', 'while-it-runs', 'every-day']
const ENVIRONMENTS = ['development', 'staging', 'production']
const KEYS: Record<string, [must: string[], may: string[]]> = {
  Rule: [['name', 'owner', 'purpose', 'says', 'version', 'checked', 'test'], ['limits', 'helpsWith', 'blocksFrom', 'before']],
  Partner: [['name', 'owner', 'purpose', 'addresses'], ['openTo', 'calls']],
  Exception: [['name', 'owner', 'rule', 'app', 'reason', 'protects', 'ends', 'record'], ['image']],
}
export const TEN = Array.from({ length: 10 }, (_, n) => `sec-${String(n + 1).padStart(2, '0')}`)
const DAY = /^\d{4}-\d{2}-\d{2}$/
const FLAW = /\b(CVE-\d{4}-\d+|GHSA(-[\w]{4}){3})\b/i

export function problems(files: Files, now = new Date()): string[] {
  const out: string[] = []
  const read = (path: string): any => { try { return parse(files.get(path) ?? '') } catch (error) { out.push(`${path}: can't be read: ${(error as Error).message.split('\n')[0]}`) } }

  for (const name of TEN) if (!files.has(`rules/${name}.yaml`)) out.push(`rules/${name}.yaml is missing. The clusters get a package only with all ten cards.`)
  for (const path of files.keys()) {
    const [folder, file] = path.split('/')
    const kind = { rules: 'Rule', partners: 'Partner', exceptions: 'Exception' }[folder!]
    if (!kind || !file?.endsWith('.yaml')) continue
    const it = read(path), say = (text: string) => out.push(`${path}: ${text}`)
    if (!it || typeof it !== 'object') { say('is empty'); continue }
    if (it.apiVersion !== 'pavedroads.dev/v1' || it.kind !== kind) say(`begins with "apiVersion: pavedroads.dev/v1" and "kind: ${kind}"`)
    if (`${it.name}.yaml` !== file) say(`name: ${it.name} is not the name of the file`)
    const [must, may] = KEYS[kind]!
    for (const key of must) if (it[key] === undefined || it[key] === null || it[key] === '') say(`${key} is missing.`)
    for (const key of Object.keys(it)) if (!['apiVersion', 'kind', ...must, ...may].includes(key)) say(`${key} does not exist here. Use ${[...must, ...may].join(', ')}.`)
    if (kind === 'Rule') rule(it, say)
    if (kind === 'Partner') partner(it, say)
    if (kind === 'Exception') exception(it, say)
  }
  lists()
  return out

  function rule(it: any, say: (text: string) => void) {
    for (const place of it.checked ?? []) if (!PLACES.includes(place)) say(`checked: ${place} does not exist. Use ${PLACES.join(', ')}.`)
    const people = it.limits?.people
    for (const n of typeof people === 'object' && people ? Object.values(people) : [people]) if (n !== undefined && !(Number(n) >= 2)) say('people: 2 at least. Nobody changes production alone.')
    const cases = it.test && files.has(it.test) ? read(it.test) : undefined
    if (it.test && !cases) return say(`test: ${it.test} is not there.`)
    if (cases && cases.rule !== String(it.name).toUpperCase()) say(`test: ${it.test} is about ${cases.rule}.`)
    for (const answer of ['refused', 'passes']) if (cases && !cases.cases?.some((c: any) => c.answer === answer)) say(`test: ${it.test} needs a case that ${answer === 'passes' ? 'passes' : 'is refused'}.`)
    for (const c of cases?.cases ?? []) if (c.answer === 'refused' && !c.says) say(`test: "${c.what}" does not say what a person reads.`)
  }

  function partner(it: any, say: (text: string) => void) {
    for (const [environment, names] of Object.entries<any>(it.addresses ?? {})) {
      if (!ENVIRONMENTS.includes(environment)) say(`addresses: ${environment} is not an environment. Use ${ENVIRONMENTS.join(', ')}.`)
      for (const name of [names].flat()) if (!/^(?=.{4,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(String(name)) || /(^|\.)(pavedroads\.\w+|localhost|local|internal|svc)$/.test(String(name))) say(`addresses: ${name} is no full host name of a partner.`)
    }
    for (const [app, line] of Object.entries<any>(it.openTo ?? {})) {
      if (!Array.isArray(line?.sends) || !line.sends.length) say(`openTo ${app}: sends is missing. Which data leaves us?`)
      if (!DAY.test(day(line?.ends))) say(`openTo ${app}: ends is missing.`)
      if (!/^P-\d+$/.test(String(line?.record))) say(`openTo ${app}: record is missing.`)
    }
    for (const app of it.calls ?? []) if (!it.openTo?.[app]) say(`calls: ${app} is not under openTo, so the partner may not call it either.`)
  }

  function exception(it: any, say: (text: string) => void) {
    if (['SEC-01', 'SEC-03'].includes(it.rule)) say(`There is no exception for ${it.rule}. Nobody leaves out a signature or the second person.`)
    else if (!TEN.includes(String(it.rule).toLowerCase())) say(`There is no rule ${it.rule}.`)
    const left = (Date.parse(day(it.ends)) - now.getTime()) / 86_400_000
    if (!DAY.test(day(it.ends)) || left > 30) say('ends: 30 days at most. Ask again when it is over.')
    if (it.rule === 'SEC-10' && !/@sha256:[0-9a-f]{64}$/.test(String(it.image))) say('image: name the image with its digest.')
    if (!/^E-\d+$/.test(String(it.record))) say('record is missing.')
    if (FLAW.test(`${it.reason} ${it.protects}`)) say('reason: strangers read this file. The number of the flaw belongs to the finding, behind our sign-in.')
  }

  function lists() {
    const versions = read('build-versions.yaml')
    for (const kind of ['app', 'tool', 'repository']) {
      const list = versions?.[kind]
      if (!Array.isArray(list) || !list.length) out.push(`build-versions.yaml: ${kind} has no version, so nothing of this kind would count.`)
      for (const v of list ?? []) if (!/^v\d+\.\d+\.\d+$/.test(String(v))) out.push(`build-versions.yaml: ${v} is no version. Write v1.0.0.`)
    }
    for (const key of Object.keys(versions ?? {})) if (!['app', 'tool', 'repository'].includes(key)) out.push(`build-versions.yaml: ${key} is no shared build. Use app, tool, repository.`)
    for (const [n, line] of (files.get('blocked.yaml') ?? '').split('\n').entries())
      if (line.trim() && !line.startsWith('#') && !/^- sha256:[0-9a-f]{64} # R-\d+$/.test(line)) out.push(`blocked.yaml:${n + 1}: write "- sha256:<64 letters> # R-1093": one digest, one run record, and no reason, because strangers read this.`)
  }
}

// A day in YAML stays text here. Somebody may still hand us a date.
const day = (value: unknown): string => value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '')
