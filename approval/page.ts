// The pages. Made on the server, without a script of their own; page.js only brings the key.
// Every word goes through `safe`. What comes from a pull request stands in a quotation, never as a heading, a label or a button.
import type { Seen } from './desk.ts'
import { shortName } from './company.ts'
import type { News } from './from-outside.ts'
import type { Earlier } from './keep.ts'
import { sheetsOf } from './requests.ts'
import { type Fact, newSince } from './sheet.ts'
import { full, team as teamName } from './words.ts'

export const safe = (text: unknown): string => String(text ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

/** `next`: the address that the page goes to by itself after five seconds. */
export function shell(title: string, body: string, me?: string, next?: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">${next ? `\n<meta http-equiv="refresh" content="5;url=${safe(next)}">` : ''}
<title>${safe(title)}</title>
<link rel="stylesheet" href="/page.css">
<script type="module" src="/page.js"></script>
</head>
<body>
<header><a href="/">Paved Roads approvals</a>${me ? `<span>${safe(full(me))}</span><a href="/keys">My passkeys</a><a href="/hurry">In a hurry</a>` : ''}</header>
<main>
${body}
</main>
</body>
</html>
`
}

/** A page with one message: an error, or something that is over. */
export const wordPage = (title: string, text: string, me?: string, link?: { to: string, says: string }, next?: string): string =>
  shell(title, `<h1>${safe(title)}</h1>\n<p>${safe(text)}</p>${link ? `\n<p><a href="${safe(link.to)}">${safe(link.says)}</a></p>` : ''}`, me, next)

/** The names of things that a program compares. They stand below what a person decides. */
const EXACT = ['Image', 'File', 'Run record', 'Pull request', 'Commit', 'Sealed value']
/** Pave merges what Pave has opened. What a person has opened waits for a person, also after every yes. */
export const byHand = ({ ask, afterwards, change }: Seen['request']): boolean => !ask && !afterwards && !change.byPave
const word = (seen: Seen): string => seen.state === 'waits' ? 'Waits' : seen.state === 'no' ? 'No' : byHand(seen.request) ? 'May be merged' : 'Goes on'

/** `noKey`: they are asked, and no passkey of theirs counts. */
export type ForMe = { me: string, refusal?: string, noKey?: 'none' | 'waits', mayNo: boolean, before?: Earlier, waitsForPave: boolean }

const NO_KEY = { none: 'You are asked, and you have no passkey here yet. <a href="/keys">Make one first</a>.', waits: 'You are asked, and your passkey waits until somebody has confirmed it. <a href="/keys">See who can do that</a>.' }

export function requestPage(seen: Seen, mine: ForMe): string {
  const { request, proofs, world, answers } = seen, { sheet } = request
  const said = answers.map(a => `<li>${safe(shortName(world.company, a.account))} said ${a.answer} at ${clock(a.at)}${a.reason ? `: ${safe(a.reason)}` : ''}${a.standIn ? ' (rehearsal)' : ''}</li>`)
  const facts = (which: (f: Fact) => boolean): string => sheet.facts.filter(which).map(f => `<dt>${safe(f.label)}</dt><dd>${safe(f.value)}</dd>`).join('')
  return shell(sheet.heading, `
<h1>${safe(sheet.heading)}</h1>
<p class="state ${seen.state}"><b>${word(seen)}.</b> ${safe(seen.title)}</p>
<dl>${facts(f => !EXACT.includes(f.label))}</dl>
${sheet.changes.length ? `<h2>What changes</h2>\n<ul class="changes">${sheet.changes.map(c => `<li>${safe(c)}</li>`).join('')}</ul>` : ''}
${proofs.length ? `<h2>What we looked at ourselves</h2>\n<ul class="proofs">${proofs.map(p => `<li class="${p.holds ? 'holds' : p.missing ? 'missing' : 'fine'}"><b>${p.holds ? 'Waits' : p.missing ? 'Missing' : 'Fine'}</b> ${p.holds || p.missing ? '' : `${safe(p.what)}: `}${safe(p.says)}</li>`).join('')}</ul>` : ''}
<dl class="exact">${facts(f => EXACT.includes(f.label))}</dl>
${said.length ? `<h2>Who said what</h2>\n<ul>${said.join('')}</ul>` : ''}
${mine.before ? since(seen, mine.before) : ''}
<section class="answer" data-request="${safe(request.id)}" data-digest="${safe(sheet.digest)}">
${mine.refusal ? `<p class="refusal">${safe(mine.refusal)}</p>` : mine.noKey ? `<p class="refusal">${NO_KEY[mine.noKey]}</p>` : `<p>You are asked. Your passkey signs the lines above, and nothing else.</p>\n<button type="button" id="yes">Say yes</button>`}
${mine.mayNo && seen.state !== 'passes' ? `<details><summary>Say no</summary><label for="reason">Why? They read this, and it stays for ten years, so no names of customers.</label><textarea id="reason" maxlength="300" rows="3"></textarea><button type="button" id="no" class="quiet">Say no</button></details>` : ''}
${seen.state === 'passes' && byHand(request) ? `<p>Nobody merges it by itself. <a href="${safe(request.url)}">Merge it on GitHub</a>.</p>` : ''}
<p id="say" role="status" aria-live="polite"></p>
</section>
${request.ask ? '' : `<details class="theirs"><summary>What ${request.afterwards ? 'the commit' : 'the pull request'} says about itself</summary>
<p>Anybody can write anything here. We did not check it.</p>
<blockquote><p>${safe(request.theirs.title)}</p><p>${safe(request.theirs.text)}</p></blockquote></details>
<p><a href="${safe(request.url)}${request.afterwards ? '' : '/files'}">Read every line on GitHub</a></p>`}`, mine.me)
}

/** Whoever is asked a second time reads only what is new. */
function since({ request }: Seen, before: Earlier): string {
  const { now, gone } = newSince(before.text, ...sheetsOf(request)), code = before.head !== request.head, rows = [...now.map(l => ['New', l]), ...gone.map(l => ['Gone', l])] as [string, string][]
  const what = before.taken && !rows.length && !code ? 'That yes was taken back, and nothing else is different.' : rows.length ? `${before.taken ? 'That yes was taken back, and' : 'Since then'} this is different:` : 'The lines above are the same as then, and the code is not.'
  return `<h2>Since your yes at ${clock(before.at)}</h2>
<p>${what}${code ? ` <a href="${safe(request.url.replace(/\/(pull|commit)\/\w+$/, ''))}/compare/${safe(before.head)}...${safe(request.head)}">Read what is new in the code</a>` : ''}</p>${rows.length ? `\n<ul class="changes">${rows.map(([word, l]) => `<li><b>${word}</b> ${safe(l)}</li>`).join('')}</ul>` : ''}`
}

/** `looking`: the first round after a start has not ended, so nobody can say yet that nothing waits. */
export function homePage(me: string, mine: Seen[], others: Seen[], news: News[], looking = false): string {
  // Many of them are called "Read a change in pave". What the pull request calls itself tells them apart, as a quotation.
  const row = (s: Seen): string => `<li><a href="/requests/${safe(s.request.id)}">${safe(s.request.sheet.heading)}</a>${!s.request.ask && s.request.theirs.title ? `<q>${safe(s.request.theirs.title)}</q>` : ''}<span>${safe(s.request.id)}. ${safe(s.title)}</span></li>`
  return shell('Paved Roads approvals', `
<h1>${mine.length ? `${mine.length === 1 ? 'One request waits' : `${mine.length} requests wait`} for you` : looking ? 'We are still looking' : 'Nothing waits for you'}</h1>
${looking ? '<p>We have just started. In two minutes everything that waits for you stands here.</p>' : ''}
${news.map(n => `<p class="state no">${safe(n.says)}${n.read ? ` <a href="${safe(n.read)}">Read it here</a>.` : ''}${n.page ? ` <a href="${safe(n.page)}">What to do now</a>` : ''}</p>`).join('')}
<ul class="list">${mine.map(row).join('')}</ul>
${others.length ? `<h2>Open, and not yours to answer</h2>\n<ul class="list">${others.map(row).join('')}</ul>` : ''}`, me)
}

export type KeyRow = { id: string, account: string, made: string, confirmed: boolean, standIn: boolean }
/** `alone`: there is no second real person yet, so nobody can confirm the passkey of a real one here. `security`: who can. */
export function keysPage(me: string, own: KeyRow[], waiting: KeyRow[], mayAdd: boolean, { alone, security }: { alone: boolean, security: string }): string {
  const counts = own.filter(k => k.confirmed).length
  const next = !own.length || counts ? '' : alone && mayAdd ? '<p class="state waits">Nobody else has a passkey that counts, so nobody can confirm yours on this page. It is done at the console of the approval machine, once: <a href="https://github.com/pavedroads/guardrails#who-says-yes">the two commands</a>.</p>' : `<p class="state waits">Yours counts for nothing until somebody from Security has confirmed it. Call them: ${safe(security)}.</p>`
  // Your last passkey that counts stays. One that nobody has confirmed goes without a touch.
  const off = (k: KeyRow): string => k.account === me && !k.standIn && (!k.confirmed || counts > 1) ? `<button type="button" class="quiet away"${k.confirmed ? ' data-touch="yes"' : ''}>Take it off</button>` : ''
  const row = (k: KeyRow, button: boolean): string => `<li data-key="${safe(k.id)}"><span>${safe(full(k.account))}, made ${clock(k.made)}, number ${safe(k.id.slice(0, 12))}</span>${k.confirmed ? '<b>Counts</b>' : button ? '<button type="button" class="confirm">Confirm with my key</button>' : '<b>Waits for its yes</b>'}${off(k)}</li>`
  return shell('My passkeys', `
<h1>My passkeys</h1>
<ul class="list keys">${own.map(k => row(k, counts > 0)).join('') || `<li><span>You have none here yet.${mayAdd ? ' The one that you sign in with is another one, and says yes to nothing.' : ''}</span></li>`}</ul>
${next}
${mayAdd ? '<p>A new passkey counts only after your old one, or somebody from Security, has confirmed it.</p>\n<button type="button" id="new-key">Make a passkey on this device</button>' : '<p>You are played in a rehearsal, so your passkey is one of code. It counts for apps of invented teams only.</p>'}
${waiting.length ? `<h2>Passkeys of others that wait for Security</h2>\n<p>Ask them in person, or in a call, before you confirm one.</p>\n<ul class="list keys">${waiting.map(k => row(k, true)).join('')}</ul>` : ''}
<p id="say" role="status" aria-live="polite"></p>`, me)
}

/** 25 December 2026, 14:32 UTC */
export const clock = (at: string): string => { const d = new Date(at); return `${d.toISOString().slice(11, 16)} UTC on ${d.getUTCDate()} ${d.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })}` }
export { teamName }
