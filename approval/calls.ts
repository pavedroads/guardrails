// pave-approval calls outwards only. Every call to Pave carries its own short paper, signed by the key service on this machine.
// The others hold only the public half, so nothing that lies elsewhere can speak in our name.
import { createHash, randomUUID } from 'node:crypto'

const text = (data: string): string => Buffer.from(data).toString('base64url')
export type Pave = { call: (method: 'GET' | 'POST', path: string, body?: object) => Promise<Response>, order: (name: string, by: string, order?: 'out' | 'in') => Promise<string>, hurry: (order: object) => Promise<string> }

export function openPave(address: string, sign: (bytes: Buffer) => Promise<Buffer>): Pave {
  async function paper(typ: 'call+jwt' | 'order+jwt', audience: string, claims: object): Promise<string> {
    const now = Math.floor(Date.now() / 1000)
    const said = `${text(JSON.stringify({ alg: 'EdDSA', typ, kid: 'pave-approval-calls' }))}.${text(JSON.stringify({ iss: 'pave-approval', aud: audience, iat: now, exp: now + 60, jti: randomUUID(), ...claims }))}`
    return `${said}.${(await sign(Buffer.from(said))).toString('base64url')}`
  }
  return {
    async call(method, path, body) {
      const said = body === undefined ? '' : JSON.stringify(body)
      const pass = await paper('call+jwt', address, { call: `${method} ${path}`, body: createHash('sha256').update(said).digest('base64url') })
      return fetch(address + path, { method, signal: AbortSignal.timeout(10_000), ...(said ? { body: said } : {}), headers: { authorization: `Bearer ${pass}`, ...(said ? { 'content-type': 'application/json' } : {}) } })
    },
    // Security puts somebody out: Pave carries this paper to the program people, and can't write one itself.
    order: (name, by, order = 'out') => paper('order+jwt', 'people', { order, name, by }),
    // What somebody stopped in a hurry (hurry.ts): this paper is for Pave itself.
    hurry: order => paper('order+jwt', 'pave', order),
  }
}
