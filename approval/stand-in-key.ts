// A passkey made of code, for the invented people and for tests. Whoever holds the seed holds all of them,
// so they count in invented teams only. The seed never lies in Git.
import { createECDH, createHash, createHmac, createPrivateKey, sign } from 'node:crypto'

const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest()
const text = (data: string | Uint8Array) => Buffer.from(data as any).toString('base64url')

export class StandInKey {
  #seed: string
  #account: string
  #origin: string

  constructor(seed: string, account: string, origin: string) {
    this.#seed = seed
    this.#account = account
    this.#origin = origin
  }

  #made(what: string) { return createHmac('sha256', this.#seed).update(`${what}:${this.#account}`).digest() }

  #key() {
    const d = this.#made('passkey')
    const curve = createECDH('prime256v1')
    curve.setPrivateKey(d)
    const point = curve.getPublicKey()
    const x = point.subarray(1, 33), y = point.subarray(33)
    return { x, y, own: createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: text(x), y: text(y), d: text(d) } }) }
  }

  #clientData(type: string, challenge: string) { return Buffer.from(JSON.stringify({ type, challenge, origin: this.#origin, crossOrigin: false })) }

  // rpIdHash, flags (person there 1, person checked 4, key inside 64), counter
  #head(rpID: string, flags: number) { return Buffer.concat([sha(rpID), Buffer.from([flags, 0, 0, 0, 0])]) }

  register(options: { challenge: string, rp: { id?: string } }): any {
    const { x, y } = this.#key(), id = this.#made('passkey number')
    const cose = Buffer.concat([Buffer.from('a5010203262001215820', 'hex'), x, Buffer.from('225820', 'hex'), y])
    const data = Buffer.concat([this.#head(options.rp.id!, 1 | 4 | 64), Buffer.alloc(16), Buffer.from([0, id.length]), id, cose])
    const word = (name: string) => Buffer.concat([Buffer.from([0x60 + name.length]), Buffer.from(name)])
    const attestation = Buffer.concat([Buffer.from([0xa3]), word('fmt'), word('none'), word('attStmt'), Buffer.from([0xa0]), word('authData'), Buffer.from([0x58, data.length]), data])
    return {
      id: text(id), rawId: text(id), type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: text(this.#clientData('webauthn.create', options.challenge)), attestationObject: text(attestation), transports: ['internal'] },
    }
  }

  /** `checked: false`: somebody touched the key, and it did not look who. No yes comes from that. */
  answer(options: { challenge: string, rpId?: string }, { checked = true } = {}): any {
    const id = this.#made('passkey number'), head = this.#head(options.rpId!, checked ? 1 | 4 : 1), client = this.#clientData('webauthn.get', options.challenge)
    return {
      id: text(id), rawId: text(id), type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: text(client), authenticatorData: text(head), signature: text(sign('sha256', Buffer.concat([head, sha(client)]), this.#key().own)) },
    }
  }
}
