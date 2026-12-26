// A real Chromium makes a passkey on our page and answers with it: page.js, the cookies and the headers have no other test.
// It runs on GitHub, and by hand in a container where CHROME names a browser. It never takes the browser of whoever sits here.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { ADDRESS, begin, played } from './begin.ts'

const CHROME = process.env.CHROME ?? (process.env.GITHUB_ACTIONS ? 'google-chrome' : undefined)

const again = async <T>(what: string, ask: () => Promise<T | undefined | false | ''>, seconds = 10): Promise<T> => {
  for (let n = 0; n < seconds * 7; n++) { const found = await ask().catch(() => undefined); if (found) return found; await wait(150) }
  throw new Error(`this never came: ${what}`)
}

/** Chromium, driven through its own port for programs. It has a passkey like the one in a laptop, and takes our address for the test's own server. */
async function browser(t: any, at: string) {
  const home = mkdtempSync(join(tmpdir(), 'browser-'))
  const chrome = spawn(CHROME!, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${home}`, `--host-resolver-rules=MAP ${new URL(ADDRESS).host} ${new URL(at).host}`, 'about:blank'], { stdio: 'ignore' })
  t.after(async () => { chrome.kill(); await wait(300); rmSync(home, { recursive: true, force: true, maxRetries: 5 }) })
  const { webSocketDebuggerUrl } = await again('the browser', async () => (await fetch(`http://127.0.0.1:${readFileSync(join(home, 'DevToolsActivePort'), 'utf8').split('\n')[0]}/json/version`)).json() as Promise<any>, 45)      // a cold machine takes its time
  const line = new WebSocket(webSocketDebuggerUrl), waiting = new Map<number, (said: any) => void>(), trouble: string[] = []
  await new Promise(done => line.addEventListener('open', done, { once: true }))
  line.addEventListener('message', ({ data }) => {
    const said = JSON.parse(String(data)), { entry, exceptionDetails } = said.params ?? {}
    if (said.id) waiting.get(said.id)?.(said)
    if (entry?.level === 'error' && entry.url?.startsWith(ADDRESS)) trouble.push(`${entry.text} ${entry.url}`)
    if (exceptionDetails) trouble.push(exceptionDetails.exception?.description ?? exceptionDetails.text)
  })
  let session: string | undefined, count = 0
  const send = async (method: string, params: object = {}): Promise<any> => {
    const id = ++count, said: any = await new Promise(done => { waiting.set(id, done); line.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) })) })
    if (said.error) throw new Error(`${method}: ${said.error.message}`)
    return said.result
  }
  session = (await send('Target.attachToTarget', { targetId: (await send('Target.createTarget', { url: 'about:blank' })).targetId, flatten: true })).sessionId
  for (const part of ['Page', 'Runtime', 'Log', 'WebAuthn']) await send(`${part}.enable`)
  await send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
  const run = async (expression: string): Promise<any> => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description)
    return result.value
  }
  const go = async (address: string, there: string): Promise<void> => { await run(`location.assign(${JSON.stringify(address)})`); await again(there, () => run(`document.readyState === 'complete' && location.href.includes(${JSON.stringify(there)})`)) }
  return { send, run, go, trouble, said: () => again('what the page says', () => run('(text => text === "One moment." ? "" : text)(document.querySelector("#say").textContent)')) as Promise<string> }
}

test('a real browser makes a passkey without a certificate, and says yes and no with it', { skip: !CHROME && 'CHROME names no browser' }, async t => {
  const s = await begin(t, played()), page = await browser(t, s.at)
  await page.go(`${ADDRESS}/sign-in?to=/keys`, '/realms/pavedroads/')
  await page.go(await s.as('an-owner')(await page.run('location.href')), '/keys')
  assert.equal(await page.run('document.cookie'), '', 'no script can read our cookies')
  await page.run('document.querySelector("#new-key").click()')
  assert.match(await page.said(), /^Your new passkey waits\./)
  // One that nobody has confirmed goes with one press, and another one can come.
  const button = (what: string): Promise<unknown> => again(what, () => page.run(`document.readyState === 'complete' && (at => { at?.click(); return Boolean(at) })(document.querySelector(${JSON.stringify(what)}))`))
  await page.go(`${ADDRESS}/keys?again`, '?again'); await button('.away')
  assert.equal(await page.said(), 'This passkey is gone. Nobody can say yes with it any more.')
  assert.equal(s.approval.passkeys.waiting().length, 0)
  await page.go(`${ADDRESS}/keys?once-more`, '?once-more'); await button('#new-key')
  assert.match(await page.said(), /^Your new passkey waits\./)
  const { id } = s.approval.passkeys.waiting()[0]!
  s.approval.passkeys.confirm(id, { account: 'the console', what: s.approval.passkeys.confirmText(id) })

  const one = s.change('another-owner', 'one'), two = s.change('another-owner', 'two', { 'src/server.ts': 'three\n' })
  await s.approval.round()
  await page.go(`${ADDRESS}/requests/product-api-refunds/${one.number}`, `/product-api-refunds/${one.number}`)
  // Reading takes longer than a visit. Whoever then says yes comes back to the same page, and it says that nothing has gone out.
  const anew = async (press: string, to: string): Promise<void> => {
    await page.send('Network.clearBrowserCookies'); await page.run(`document.querySelector(${JSON.stringify(press)}).click()`)
    await again('the sign-in', () => page.run('document.readyState === "complete" && location.href.includes("/realms/pavedroads/")'))
    assert.match(page.trouble.splice(0).join(' '), /^\S.* 401 /, 'the browser writes the 401 down, and nothing else went wrong')
    await page.go(await s.as('an-owner')(await page.run('location.href')), to)
  }
  await anew('#yes', `/product-api-refunds/${one.number}`)
  assert.equal(await page.said(), 'You are signed in again. Nothing has gone out yet, so press once more.')
  await page.run('document.querySelector("#yes").click()')
  await again('Yes. Now it can be merged on GitHub. Nobody does that by itself.', async () => await page.said() === 'Yes. Now it can be merged on GitHub. Nobody does that by itself.')
  assert.equal(s.github.check('product-api-refunds', one.head).conclusion, 'neutral')
  await page.go(`${ADDRESS}/requests/product-api-refunds/${two.number}`, `/product-api-refunds/${two.number}`)
  // The visit ends while somebody still writes. After the sign-in their words are there, and one press more is enough.
  await page.run('document.querySelector("#reason").value = "It pays twice"')
  await anew('#no', `/product-api-refunds/${two.number}`)
  assert.equal(await page.said(), 'You are signed in again, and your words are still here. Nothing has gone out yet, so press once more.')
  assert.deepEqual(await page.run('[document.querySelector("#reason").value, document.querySelector("#reason").closest("details").open, sessionStorage.length]'), ['It pays twice', true, 0])
  await page.run('document.querySelector("#no").click()')
  await again('You said no. They read your reason on their pull request.', async () => await page.said() === 'You said no. They read your reason on their pull request.')
  assert.match(s.github.check('product-api-refunds', two.head).output.title, /said no: It pays twice$/)
  // A plain form, without a script: the browser itself says which page it comes from.
  await page.go(`${ADDRESS}/keys?last`, '?last'); await button('header button')
  await again('the page after signing out', () => page.run('document.readyState === "complete" && document.querySelector("h1").textContent === "You are signed out here"'))
  await page.go(`${ADDRESS}/keys`, '/realms/pavedroads/')
  assert.deepEqual(page.trouble, [])
})

test('in a hurry, on a phone, with the keyboard alone: one page after the other, and the whole name on the button', { skip: !CHROME && 'CHROME names no browser' }, async t => {
  const s = await begin(t, played({ 'strong-accounts.yaml': 'github: {platform: an-owner, security: another-owner}\n' })), page = await browser(t, s.at)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 2, mobile: true })
  const press = async (key: string, code: number, text?: string): Promise<void> => { for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code, ...(text && type === 'keyDown' ? { text } : {}) }) }
  /** Goes on with the tab key until this stands under it, and opens it. */
  const open = async (name: string, there: string): Promise<void> => {
    for (let n = 0; await page.run('(at => at?.matches("a") ? (at.querySelector("b") ?? at).textContent : "")(document.activeElement)') !== name; n++) { assert.ok(n < 60, `the keyboard never reaches ${name}`); await press('Tab', 9) }
    await press('Enter', 13, '\r')
    await again(there, () => page.run(`document.readyState === 'complete' && location.pathname === ${JSON.stringify(there)}`))
    assert.equal(await page.run('document.documentElement.scrollWidth <= innerWidth'), true, `${there} is wider than the phone`)
  }
  await page.go(`${ADDRESS}/sign-in?to=/keys`, '/realms/pavedroads/')
  await page.go(await s.as('an-owner')(await page.run('location.href')), '/keys')
  await page.run('document.querySelector("#new-key").click()'); await page.said()
  const { id } = s.approval.passkeys.waiting()[0]!
  s.approval.passkeys.confirm(id, { account: 'the console', what: s.approval.passkeys.confirmText(id) })
  await open('In a hurry', '/hurry'); await open('Put somebody out', '/hurry/out'); await open('Owen Price', '/hurry/out/owen-price')
  assert.deepEqual(await page.run('[document.activeElement.id, document.querySelector("label").textContent, document.querySelector("#go").textContent]'), ['reason', 'Why does Owen Price have to go? One sentence. It stays for ten years, so no names of customers.', 'Put Owen Price out'])
  await page.send('Input.insertText', { text: 'The laptop was stolen' })
  await press('Tab', 9); await press('Enter', 13, '\r')
  assert.equal(await page.said(), 'Owen Price is out here. The next page says when their sign-in has closed.')
  await again('the page of what happened', () => page.run('location.pathname === "/hurry/1" && document.readyState === "complete"'))
  assert.match(await page.run('document.querySelector("main")?.innerText ?? document.body.innerText'), /Owen Price is out[\s\S]*The laptop was stolen/)
  await page.go(`${ADDRESS}/not-me`, '/not-me'); await open('I said no yes here', '/not-me/key')
  await press('Tab', 9)
  for (let n = 0; await page.run('document.activeElement?.id') !== 'go'; n++) { assert.ok(n < 20); await press('Tab', 9) }
  await press('Enter', 13, '\r')
  assert.equal(await page.said(), 'It has stopped. Security is called.')
  assert.equal(s.approval.passkeys.keysOf('an-owner').length, 0)
  assert.deepEqual(page.trouble, [])
})
