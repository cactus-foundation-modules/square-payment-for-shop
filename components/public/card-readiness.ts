// Whether Square's card form has finished building, as something "Place order"
// can wait on rather than a flag it can only read.
//
// The form takes a few seconds to appear: the checkout fetches its config, the
// Square SDK loads from Square's own servers, the card is built (sometimes more
// than once, see the fallback ladder in SquareCardFields) and attached. It is
// rebuilt from nothing every time the shopper picks card again after trying
// another method. A shopper who pressed "Place order" inside that window used to
// be told "The card payment form is not ready yet." - true, unhelpful, and
// enough to make a real customer give up on a large order. Now the press waits
// for the form, and says something the shopper can act on once it has an answer.

export type CardReadinessOutcome =
  | { state: 'ready' }
  | { state: 'failed'; message: string }
  | { state: 'timeout' }

export type CardReadiness = {
  /** Resolves once the form is built, has failed to build, or `timeoutMs` has
   *  gone by - whichever comes first. Never rejects. */
  wait: (timeoutMs: number) => Promise<CardReadinessOutcome>
  markReady: () => void
  markFailed: (message: string) => void
  /** Back to "still building", for a form being taken down to be built again. */
  reset: () => void
}

export function createCardReadiness(): CardReadiness {
  let settled: CardReadinessOutcome | null = null
  let waiters: Array<(outcome: CardReadinessOutcome) => void> = []

  function settle(outcome: CardReadinessOutcome) {
    settled = outcome
    const pending = waiters
    waiters = []
    for (const resolve of pending) resolve(outcome)
  }

  return {
    wait(timeoutMs) {
      if (settled) return Promise.resolve(settled)
      return new Promise((resolve) => {
        let done = false
        const finish = (outcome: CardReadinessOutcome) => {
          if (done) return
          done = true
          clearTimeout(timer)
          resolve(outcome)
        }
        const timer = setTimeout(() => {
          waiters = waiters.filter((w) => w !== finish)
          finish({ state: 'timeout' })
        }, timeoutMs)
        waiters.push(finish)
      })
    },
    markReady() { settle({ state: 'ready' }) },
    markFailed(message) { settle({ state: 'failed', message }) },
    reset() { settled = null },
  }
}
