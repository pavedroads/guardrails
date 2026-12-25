import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { problems } from '../files.ts'

const root = join(import.meta.dirname, '../..')
const ours = () => new Map(['build-versions.yaml', 'blocked.yaml', ...['rules', 'tests', 'partners', 'exceptions'].flatMap(f => readdirSync(join(root, f)).map(n => `${f}/${n}`))].map(p => [p, readFileSync(join(root, p), 'utf8')]))
const now = new Date('2026-12-25T10:00:00Z')
const E12 = `apiVersion: pavedroads.dev/v1
kind: Exception
name: sec-04-payouts
owner: security
rule: SEC-04
app: payouts
reason: The new version of the bank's library breaks our file
protects: Only payout-file runs this code, and nobody can call a job
ends: 2027-01-20
record: E-12
`
const changed = (path: string, from: string | RegExp, to: string) => { const files = ours(); const text = files.get(path)!; const next = text.replace(from, to); assert.notEqual(next, text, 'the test changes nothing'); return files.set(path, next) }
const has = (files: Map<string, string>, words: RegExp) => assert.ok(problems(files, now).some(p => words.test(p)), problems(files, now).join('\n') || 'nothing was said')

test('our own files are right', () => assert.deepEqual(problems(ours(), now), []))
test('A rule that got lost', () => { const files = ours(); files.delete('rules/sec-07.yaml'); has(files, /sec-07.yaml is missing/) })
test('One person is enough', () => has(changed('rules/sec-03.yaml', 'people: 2', 'people: 1'), /2 at least/))
test('Sometimes', () => has(changed('rules/sec-04.yaml', 'staging, release, every-day', 'sometimes'), /sometimes does not exist/))
test('A rule in a hurry', () => has(changed('rules/sec-09.yaml', /test:.*\n/, ''), /test is missing/))
test('a rule whose test refuses nothing', () => has(changed('tests/sec-05.yaml', /answer: refused/g, 'answer: passes'), /is refused/))
test('A version nobody has added: a branch is no version', () => has(changed('build-versions.yaml', /^app: .*$/m, 'app: [main]'), /main is no version/))
for (const [what, line] of [['no digest', '- refunds:v1.0.0 # R-1'], ['the number of its flaw', `- sha256:${'a'.repeat(64)} # CVE-2026-1234`], ['no run record', `- sha256:${'a'.repeat(64)}`]])
  test(`a blocked image with ${what} is refused`, () => { const files = ours(); files.set('blocked.yaml', `${files.get('blocked.yaml')}${line}\n`); has(files, /blocked.yaml:\d+: write/) })
test('a blocked image as it should be', () => { const files = ours(); files.set('blocked.yaml', `${files.get('blocked.yaml')}- sha256:${'a'.repeat(64)} # R-1093\n`); assert.deepEqual(problems(files, now), []) })
test('A word from elsewhere', () => has(changed('partners/bank.yaml', 'staging:', 'test:'), /test is not an environment/))
for (const name of ['10.0.0.7', 'refunds.production.pavedroads.localhost', '"*.bank.example"']) test(`A partner in our own house: ${name}`, () => has(changed('partners/bank.yaml', 'api.bank.example', name), /no full host name/))
// Whom the partner may call grows with each app that asks. This test once wanted exactly one name there, and was red on the next app's request.
test('a partner that may call an app without a yes', () => has(changed('partners/card-processor.yaml', /^calls: .*$/m, 'calls: [ledger]'), /ledger is not under openTo/))
test('an exception as it should be', () => assert.deepEqual(problems(ours().set('exceptions/sec-04-payouts.yaml', E12), now), []))
test('Too long', () => has(ours().set('exceptions/sec-04-payouts.yaml', E12.replace('2027-01-20', '2027-06-01')), /30 days at most/))
test('The second person', () => has(ours().set('exceptions/sec-03-payouts.yaml', E12.replaceAll('sec-04', 'sec-03').replace('SEC-04', 'SEC-03')), /There is no exception for SEC-03/))
test('A rule that is not there', () => has(ours().set('exceptions/sec-04-payouts.yaml', E12.replace('SEC-04', 'SEC-44')), /There is no rule SEC-44/))
test('Too much in the reason', () => has(ours().set('exceptions/sec-04-payouts.yaml', E12.replace('The new version', 'CVE-2027-1234, the new version')), /belongs to the finding/))
