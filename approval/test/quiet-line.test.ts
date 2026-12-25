import assert from 'node:assert/strict'
import http from 'node:http'
import { test } from 'node:test'
import { begin } from './begin.ts'

// The door in front of this page keeps a quiet connection for later. Node would close it after five seconds, which is about as long as somebody looks for their key between two presses.
test('A yes after a quiet moment: a connection that was quiet for more than five seconds still gets its answer', async t => {
  const s = await begin(t), line = new http.Agent({ keepAlive: true, maxSockets: 1 }), ports = new Set<number>()
  t.after(() => line.destroy())
  const ask = (): Promise<number> => new Promise((done, failed) => { const q = http.get(`${s.at}/health`, { agent: line }, answer => { ports.add(answer.socket.localPort!); answer.resume().on('end', () => done(answer.statusCode!)) }).on('error', failed); q.setTimeout(5_000) })
  assert.equal(await ask(), 200)
  await new Promise(done => setTimeout(done, 7_000))
  assert.deepEqual([await ask(), ports.size], [200, 1], 'and it is the same connection')
})
