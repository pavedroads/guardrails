// How far the sign-in is with somebody who has to go, or comes in again, in words. Only what the sign-in said itself counts as done.
import type { Event, Order, Step } from './hurry.ts'
import { safe } from './page.ts'

const WIKI = 'https://github.com/pavedroads/team-platform/blob/main/org/people.md#in-a-hurry'
const time = (at = ''): string => `${at.slice(11, 16)} UTC`
const isDone = (o?: Order): boolean => o?.went !== undefined && o.went !== 'refused'
/** Longer than a minute is too long on such a day. */
const isLate = (o: Order): boolean => o.went === 'refused' || (!o.went && Date.now() - Date.parse(o.since) > 60_000)

function onItsWay(o: Order, silent: string): string {
  if (o.went === 'refused') return `The sign-in refused the order at ${time(o.at)}. A new one follows`
  return isLate(o) ? `The order waits since ${time(o.since)}, because ${silent} does not answer` : `The order is on its way since ${time(o.since)}`
}

/** One account of theirs. After "that was not me" two orders follow each other: the first ends every sign-in, and the second lets them come again. */
function oneAccount(e: Event, first: Order, second: Order | undefined, silent: string, line?: boolean): string {
  if (first.went === 'nobody') return 'they have no account there, so there is nothing to do'
  if (first.went === 'out again') return 'it stays closed, because Security has put them out once more'
  if (first.order === 'in') {
    if (!isDone(first)) return `still closed. ${onItsWay(first, silent)}`
    return line === undefined ? `open since ${time(first.at)}` : line ? 'open, with their line in company-org' : `nothing keeps them out since ${time(first.at)}. It opens with their line in company-org`
  }
  if (!isDone(first)) return `still open. ${onItsWay(first, silent)}`
  if (e.what !== 'not-me') return `closed since ${time(first.at)}. A pass that they still hold ends by itself within five minutes`
  const ended = `every one of theirs ended at ${time(first.at)}.`
  return isDone(second) ? `${ended} They can sign in anew` : `${ended} They can't sign in anew yet. ${second ? onItsWay(second, silent) : 'The order for that follows'}`
}

/** One line for each of their accounts. Nothing: no order went out yet, it was over before, or Pave can't say how it went. Then the words of the step count.
 *  `line`: does the line of this real person stand in company-org? Undefined: it never left. */
export function signIn(e: Event, step: Step, all: Order[], line?: boolean): { done: boolean, says: string }[] {
  const mine = all.filter(o => o.step === step.step), accounts = [...new Set(mine.map(o => o.account))], silent = /^Pave does not/.test(step.says ?? '') ? 'Pave' : 'the sign-in'
  if (step.done && !mine.every(o => isDone(o) && o.went !== 'taken')) return []
  return accounts.map(account => {
    const [first, second] = mine.filter(o => o.account === account)
    return { done: isDone(first) && (e.what !== 'not-me' || isDone(second)), says: `${accounts.length > 1 ? `${account}: ` : ''}${oneAccount(e, first!, second, silent, line)}` }
  })
}

/** Nobody waits for a sign-in that does not answer. Platform does it by hand, and the order goes on trying. */
export function byHand(e: Event, steps: Step[], all: Order[], by: string): string {
  const late = all.filter(o => isLate(o) && !steps.find(s => s.step === o.step)?.done)
  if (!late.length) return ''
  return `<h2>Do this now</h2>
<p>${late[0]!.order === 'out' ? 'Whoever has their laptop can still sign in. Do not wait: somebody from Platform closes the sign-in by hand' : 'They can\'t sign in yet. Somebody from Platform can open the sign-in by hand'}, on the machine of the clusters:</p>
${late.map(o => `<p class="exactly"><code>/srv/tools/kubectl --context k3d-platform -n sign-in exec deploy/people -- /nodejs/bin/node /app/main.ts ${o.order} ${safe(o.account)} ${safe(by)}</code></p>`).join('\n')}
<p class="small">The order goes on trying by itself, and both together do no harm. This answers with an error too? <a href="${WIKI}">"In a hurry" in the wiki of Platform</a> says what else there is.</p>`
}
