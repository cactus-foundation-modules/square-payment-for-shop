// When to offer "Pay on Square's secure page instead" under a card form that is
// not appearing.
//
// Square's card form is built inside our page by Square's own script, and that
// script can be stopped from ever arriving - an ad blocker, a corporate
// firewall, a connection that gives up halfway. A shopper left looking at
// "Loading the card form…" has no way forward from here, and one real shopper
// with a large basket gave up at exactly that point. Square's own hosted page
// is not loaded inside ours, so it gets past most of what stops the form here
// (though not a network that blocks Square altogether), and it is offered as
// the way out.
//
// Not straight away: on an ordinary connection the form takes a few seconds,
// and a button inviting the shopper elsewhere while it is still turning up
// would send people off the page for nothing. Straight away if the build has
// already failed outright, since there is nothing left to wait for.

// How long a form may spend building before the way out is offered. Several
// times a normal build on a slow connection, and well inside the wait "Place
// order" itself is prepared to sit through, so a shopper who presses that
// button and is told the form is slow has already been shown this.
export const HOSTED_FALLBACK_AFTER_MS = 8000

export type HostedFallbackInput = {
  /** Whether the checkout handed over a way to pay on Square's page at all - an
   *  older shop does not, and then there is nothing to offer. */
  available: boolean
  /** The card form is built and on screen. */
  ready: boolean
  /** The build gave up - an SDK that would not load, every attempt rejected. */
  failed: boolean
  /** How long the current build has been running, in milliseconds. */
  waitedMs: number
}

export function shouldOfferHostedFallback({ available, ready, failed, waitedMs }: HostedFallbackInput): boolean {
  if (!available || ready) return false
  return failed || waitedMs >= HOSTED_FALLBACK_AFTER_MS
}
