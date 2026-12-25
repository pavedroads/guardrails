// The yes for a look inside. The permit lies beside our tool in the store, where the last check of a cluster reads it.
// A copy goes to Pave, and Pave hands it to the door for looks in that cluster, which checks it once more.
import type { Ask } from './asks.ts'
import { type Key, permitLook } from './permit.ts'
import { besideImage } from './proofs.ts'
import type { Registry } from './registry.ts'

/** Outside production one person is enough, so there nobody but the asker stands behind the look, and the permit says so. */
export async function answerLook({ store, key, tool, repository, now }: { store: Registry, key: Key, tool: string | undefined, repository: string, now: Date }, ask: Ask, by: string | undefined): Promise<{ permit: object }> {
  if (!tool) throw new Error('the tool for a look is not built yet, so there is nothing that a permit could open')
  const approvedBy = by ?? (ask.environment === 'production' ? undefined : ask.person)
  if (!approvedBy) throw new Error('nobody said yes')
  await permitLook(store, key, tool, { app: ask.app, environment: ask.environment!, person: ask.person, approvedBy, record: ask.record, minutes: Number(ask.minutes) }, now)
  // Read back from the store: what Pave gets is exactly what the last check finds there.
  for (const bundle of (await besideImage(store, repository, tool)).bundles as any[]) {
    const { predicate } = JSON.parse(Buffer.from(String(bundle?.dsseEnvelope?.payload ?? 'e30='), 'base64').toString())
    if (predicate?.record === ask.record && predicate.timestamp === now.toISOString()) return { permit: bundle }
  }
  throw new Error('the permit does not lie in the store yet')
}
