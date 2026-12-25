// The very first passkey is confirmed by hand, at the console of the approval machine, with two people present. All later ones are confirmed on the page.
// node first-key.ts FILE ACCOUNT        shows the passkeys that wait for this account
// node first-key.ts FILE ACCOUNT ID     confirms exactly that one
import { Passkeys } from './passkeys.ts'

const [file, account, id] = process.argv.slice(2)
const passkeys = new Passkeys(file, process.env.ADDRESS ?? 'http://approve.pavedroads.localhost:7080')
const waiting = passkeys.keysOf(account, true).filter(key => !key.confirmed)
if (!id) for (const key of waiting) console.log(`${key.id}   ${passkeys.confirmText(key.id)}`)
else if (!waiting.some(key => key.id === id)) throw new Error(`${account} has no waiting passkey with this number`)
else { passkeys.confirm(id, { account: 'the console', what: passkeys.confirmText(id) }); console.log(`From now on this passkey can say yes for ${account}`) }
