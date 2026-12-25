// A permit says when it was signed, and a look or a secret ends by the clock. So our key signs no permit while our clock and GitHub's stand two minutes apart.
// Each answer of GitHub brings its time. Between two answers a clock that can't be set counts on, so we also notice when only ours is moved.
// Some answers come out of a cache, with the time when they were made: up to 167 seconds old, seen on 25 December. An old time proves nothing,
// so the newest one of the last ten to twenty minutes counts. A time that was too new by mistake is forgotten after that.
import type { Key } from './permit.ts'

const APART = 120_000, WINDOW = 600_000
export class Clock {
  readonly #now: () => number
  readonly #steady: () => number
  /** How far their time is ahead of our steady clock: the most that was heard in this window, and in the one before. */
  #windows: { since: number, lead: number }[] = []
  constructor(now: () => number = Date.now, steady: () => number = () => performance.now()) { this.#now = now; this.#steady = steady }

  /** The `Date` of an answer of GitHub, in whole seconds. */
  hear(date: string | null): void {
    const at = this.#steady(), lead = Date.parse(date ?? '') - at, [window] = this.#windows
    if (Number.isNaN(lead)) return
    if (window && at - window.since < WINDOW) window.lead = Math.max(window.lead, lead)
    else this.#windows = [{ since: at, lead }, ...(window ? [window] : [])]
  }

  /** How far ours is ahead, in milliseconds. Nobody knows before GitHub has answered once. */
  apart(): number | undefined { return this.#windows.length ? this.#now() - this.#steady() - Math.max(...this.#windows.map(w => w.lead)) : undefined }

  wrong(): string | undefined {
    const apart = this.apart()
    return apart !== undefined && Math.abs(apart) >= APART ? `our clock is ${Math.floor(Math.abs(apart) / 60_000)} minutes ${apart > 0 ? 'ahead of' : 'behind'} GitHub's, so nothing is signed until somebody has set it` : undefined
  }

  check(): void {
    const why = this.apart() === undefined ? 'GitHub has not told us the time yet, so nothing is signed' : this.wrong()
    if (why) throw new Error(why)
  }
}

/** The same key, and it signs only in time. */
export const inTime = (key: Key, clock: Clock): Key => ({ ...key, sign: async bytes => { clock.check(); return key.sign(bytes) } })
