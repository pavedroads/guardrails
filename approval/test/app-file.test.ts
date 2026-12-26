// The lines of the trial in the days of planning: 28 risky and 12 ordinary ones. 11 of the risky ones are refused before anybody is asked,
// by the check of the contract (`company-specs/app-file`), so 17 stand here. The answers are the same as there.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stringify } from 'yaml'
import { appChange } from '../app-file.ts'
import { valuesOf } from '../sheet.ts'

const app = () => ({
  apiVersion: 'pavedroads.dev/v1', kind: 'App', name: 'refunds', owner: 'checkout', purpose: 'Gives a customer their money back', tier: 'critical', data: 'confidential',
  components: {
    api: { type: 'api', openTo: { 'merchant-app': ['ask', 'read'], 'partner/card-processor': ['reply'], public: ['pay'] } as any, calls: ['payments'], uses: ['db'], settings: { REFUND_WINDOW_DAYS: 120 } as any, objectives: { availability: '99.9%', within: '500 ms' }, environments: { production: { copies: 3 } } },
    desk: { type: 'web', openTo: ['team/settlement'] as any },
    job: { type: 'job', schedule: '30 2 * * 1-5' },
  } as any,
  resources: { db: { type: 'database', purpose: 'Remembers every refund', keep: '5 years', environments: { production: { size: 'medium' } } }, asked: { type: 'topic' } } as any,
})
type App = ReturnType<typeof app>
const answer = (change: (a: App) => void) => {
  const before = app(), after = app()
  change(after)
  const c = appChange(stringify(before), stringify(after))
  return { who: c.security.length ? 'Security' : c.lost.length ? 'approver' : 'a colleague', ...c }
}

const RISKY: [string, string, (a: App) => void][] = [
  ['opened to the public', 'Security', a => { a.components.desk.openTo = ['team/settlement', 'public'] }],
  ['the public may do more', 'Security', a => { a.components.api.openTo.public = ['pay', 'read', 'write'] }],
  ['the page of a team opened to the public', 'Security', a => { a.components.desk.openTo = ['public'] }],
  ['outside agents let in', 'Security', a => { a.components.helper = { type: 'api', openTo: { agents: ['read'] } } }],
  ['a partner may do more', 'Security', a => { a.components.api.openTo['partner/card-processor'] = ['reply', 'write'] }],
  ['data lowered to public', 'Security', a => { a.data = 'public' }],
  ['tier lowered to low', 'Security', a => { a.tier = 'low' }],
  ['a new component off the path, and public', 'Security', a => { a.components.extra = { type: 'custom', openTo: { public: ['anything'] } } }],
  ['kept for a day, not five years', 'Security', a => { a.resources.db.keep = '1 days' }],
  ['keep removed', 'Security', a => { delete a.resources.db.keep }],
  ['the database removed', 'approver', a => { delete a.resources.db; a.components.api.uses = [] }],
  ['opened to all staff, with write', 'a colleague', a => { a.components.api.openTo.staff = ['read', 'write'] }],
  ['another app may do more', 'a colleague', a => { a.components.api.openTo['merchant-app'] = ['ask', 'read', 'hold', 'pay'] }],
  ["the api gets the card processor's key", 'a colleague', a => { a.components.api.calls = ['payments', 'partner/card-processor']; a.components.api.secrets = ['CARD_PROCESSOR_KEY'] }],
  ['a wild value, only in production', 'a colleague', a => { a.components.api.environments.production.settings = { REFUND_WINDOW_DAYS: 99999 } }],
  ['no copies in production', 'a colleague', a => { a.components.api.environments.production.copies = 0 }],
  ['a goal so easy that nobody is called', 'a colleague', a => { a.components.api.objectives = { availability: '10%', within: '5 hours' } }],
  ['a door for an app that does not call yet', 'a colleague', a => { a.components.api.openTo.payouts = ['write'] }],
]
const ORDINARY: [string, (a: App) => void][] = [
  ['one copy more', a => { a.components.api.environments.production.copies = 4 }], ['a new setting', a => { a.components.api.settings.SHOW_REASON = 'yes' }],
  ['a stricter goal', a => { a.components.api.objectives.within = '400 ms' }], ['a new worker with its topic', a => { a.components.mailer = { type: 'worker', uses: ['made'] }; a.resources.made = { type: 'topic' } }],
  ['another time for the job', a => { a.components.job.schedule = '0 3 * * 1-5' }], ['a bigger worker', a => { a.components.job.environments = { production: { size: 'large' } } }],
  ['the public door closes', a => { delete a.components.api.openTo.public }], ['kept longer', a => { a.resources.db.keep = '6 years' }], ['a new app may read', a => { a.components.api.openTo.payouts = ['read'] }],
  ['a new secret name', a => { a.components.api.secrets = ['MAIL_KEY'] }], ['a bigger database', a => { a.resources.db.environments.production.size = 'large' }], ['another purpose', a => { a.resources.db.purpose = 'Remembers each refund and why' }],
]
for (const [what, who, change] of RISKY) test(`a risky line: ${what}`, () => assert.equal(answer(change).who, who))
for (const [what, change] of ORDINARY) test(`an ordinary line: ${what}`, () => assert.deepEqual([answer(change).who, answer(change).rest], ['a colleague', true]))

test('a door alone needs nobody but Security, a door beside other lines needs a colleague too', () => {
  assert.equal(answer(a => { a.data = 'public' }).rest, false)
  assert.equal(answer(a => { a.data = 'public'; a.components.api.settings.SHOW_REASON = 'yes' }).rest, true)
})
test('a type is for good', () => assert.deepEqual(answer(a => { a.components.job.type = 'worker' }).forGood, ['job was a job. A type is for good.']))
test('a comment is read too', () => assert.equal(appChange('name: refunds\n', 'name: refunds # a note\n').rest, true))

test('a setting that nobody had written is not "none" on the page: ours counted until now', () => {
  const before = 'components: {api: {type: api}}\nresources: {db: {type: database}}\n', after = 'components: {api: {type: api, calls: [payments], environments: {production: {copies: 3}, staging: {copies: 2}}}}\nresources: {db: {type: database, environments: {production: {size: medium}}}}\n'
  assert.deepEqual(valuesOf({ path: 'app.yaml', before, after }), ['api: calls payments: none → yes', 'api: environments production copies: not written, so 2 → 3', 'api: environments staging copies: not written, so 1 → 2', 'db: environments production size: not written → medium'])
})
