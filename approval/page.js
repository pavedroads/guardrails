// The browser's half of a yes. It needs no package: Chrome 129, Firefox 119 and Safari 18.4 bring these functions themselves.
export const tell = text => { const say = document.querySelector('#say'); if (say) say.textContent = text }

// A visit lasts four minutes, and the next one needs no click. Whoever pressed a button meanwhile comes back here: nothing has gone out, and what they had typed is there again.
const typed = document.querySelector('#reason'), kept = sessionStorage.getItem(location.pathname)
if (kept !== null) {
  sessionStorage.removeItem(location.pathname)
  if (kept && typed) { typed.value ||= kept; typed.closest('details')?.setAttribute('open', '') }
  tell(`You are signed in again${kept && typed ? ', and your words are still here' : ''}. Nothing has gone out yet, so press once more.`)
}

export async function send(path, body = {}) {
  const answer = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (answer.status === 401) {
    sessionStorage.setItem(location.pathname, typed?.value ?? '')
    location.assign(`/sign-in?to=${location.pathname}`)
    throw new Error('Sign in once more.')
  }
  const said = await answer.json()
  if (!answer.ok) throw new Error(said.say)
  return said
}

export const own = async options => (await navigator.credentials.get({ publicKey: PublicKeyCredential.parseRequestOptionsFromJSON(options) })).toJSON()

function when(button, what) {
  button?.addEventListener('click', async () => {
    button.disabled = true
    try { tell((await what()).say); setTimeout(() => location.reload(), 1500) } catch (error) {
      tell(error.name === 'NotAllowedError' ? 'No key was used, so nothing happened.' : error.message)
      button.disabled = false
    }
  })
}

// The server makes the challenge out of the text that this page shows, so the passkey signs exactly that.
const box = document.querySelector('.answer'), request = box?.dataset.request, digest = box?.dataset.digest
when(document.querySelector('#yes'), async () => send(`/requests/${request}/yes`, await own(await send(`/requests/${request}/ask`, { digest }))))
when(document.querySelector('#no'), () => send(`/requests/${request}/no`, { digest, reason: document.querySelector('#reason').value }))

when(document.querySelector('#new-key'), async () => {
  const key = await navigator.credentials.create({ publicKey: PublicKeyCredential.parseCreationOptionsFromJSON(await send('/keys/ask')) })
  return send('/keys/add', key.toJSON())
})
for (const button of document.querySelectorAll('.confirm')) {
  const key = button.closest('[data-key]').dataset.key
  when(button, async () => send(`/keys/${key}/confirm`, await own(await send(`/keys/${key}/ask`))))
}
for (const button of document.querySelectorAll('.away')) {
  const key = button.closest('[data-key]').dataset.key
  when(button, async () => send(`/keys/${key}/away`, button.dataset.touch ? await own(await send(`/keys/${key}/away-ask`)) : {}))
}
