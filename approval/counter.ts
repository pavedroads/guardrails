// The counter between two users of this machine. pave-outside looks at everything, and holds no password. What it may do at GitHub it asks for here.
// systemd starts this as pave-approval for each question, with the connection as its input and output (pave-counter.socket). So it answers also while pave-approval stands still.
//   token refunds     a token for this one repository and one hour. It reads files and writes issues, so nobody can set the check "approval" with it, or sign a permit
//   past              what came past us in `org` and `guardrails`, for the alarm to Security
import { readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import { appJwt, GitHub, type Rights } from './github.ts'
import { openKeys, signAsApp } from './keys.ts'

export type Parts = { token: (repository: string, rights: Rights) => Promise<{ token: string, expires_at: string }>, past: () => object }
export const ALARMS: Rights = { contents: 'read', issues: 'write' }
/** No alarm belongs there, and strangers must not read what Porthos found. */
const CLOSED = ['porthos-results']

export async function answer(question: string, parts: Parts): Promise<object> {
  const repository = /^token ([a-z0-9._-]{1,100})$/i.exec(question.trim())?.[1]
  if (repository && !CLOSED.includes(repository.toLowerCase())) { const { token, expires_at } = await parts.token(repository, ALARMS); return { token, expires_at } }
  if (question.trim() === 'past') return parts.past()
  return { no: 'This counter gives a token for the issues of one repository, and says what came past us. Nothing else.' }
}

/** The other side of the counter. */
export async function ask(address: string, question: string): Promise<any> {
  const line = connect(address)
  let text = ''
  line.setTimeout(30_000, () => line.destroy(new Error('the counter does not answer')))
  line.end(question)
  for await (const part of line) text += part
  if (!text) throw new Error('the counter gave no answer')
  const said = JSON.parse(text)
  if (said.no) throw new Error(said.no)
  return said
}

if (import.meta.main) {
  const settings = JSON.parse(readFileSync('/etc/pave-approval/settings.json', 'utf8'))
  let question = ''
  for await (const part of process.stdin) question += part
  const said = await answer(question, {
    token: (repository, rights) => new GitHub({ organisation: settings.organisation, jwt: appJwt(settings.app, signAsApp(openKeys(settings.keyService, `${settings.secrets}/pave-approval.password`))) }).make(repository, rights),
    past: () => {
      const db = new DatabaseSync(`${settings.data}/approval.db`, { readOnly: true })
      try { return JSON.parse((db.prepare("SELECT value FROM facts WHERE name = 'came past us'").get() as any)?.value ?? '[]') } finally { db.close() }
    },
  }).catch((error: Error) => { console.error(error.message); return { no: error.message } })
  process.stdout.write(JSON.stringify(said))
}
