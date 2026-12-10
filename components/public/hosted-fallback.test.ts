import { describe, expect, it } from 'vitest'
import { HOSTED_FALLBACK_AFTER_MS, shouldOfferHostedFallback } from '@/modules/square-payment-for-shop/components/public/hosted-fallback'

// When a shopper looking at a card form that is not appearing is offered
// Square's own page instead.

const base = { available: true, ready: false, failed: false, waitedMs: 0 }

describe('shouldOfferHostedFallback', () => {
  it('is not offered while the form is still within an ordinary build time', () => {
    expect(shouldOfferHostedFallback(base)).toBe(false)
    expect(shouldOfferHostedFallback({ ...base, waitedMs: HOSTED_FALLBACK_AFTER_MS - 1 })).toBe(false)
  })

  it('is offered once the form has been building for too long', () => {
    expect(shouldOfferHostedFallback({ ...base, waitedMs: HOSTED_FALLBACK_AFTER_MS })).toBe(true)
    expect(shouldOfferHostedFallback({ ...base, waitedMs: HOSTED_FALLBACK_AFTER_MS * 3 })).toBe(true)
  })

  // Nothing left to wait for.
  it('is offered straight away when the build has failed', () => {
    expect(shouldOfferHostedFallback({ ...base, failed: true })).toBe(true)
  })

  it('is never offered once the form is ready', () => {
    expect(shouldOfferHostedFallback({ ...base, ready: true, waitedMs: HOSTED_FALLBACK_AFTER_MS * 3 })).toBe(false)
    expect(shouldOfferHostedFallback({ ...base, ready: true, failed: true })).toBe(false)
  })

  // An older shop hands over no way to pay elsewhere, so there is no button
  // that could do anything.
  it('is never offered when the checkout cannot hand over', () => {
    expect(shouldOfferHostedFallback({ ...base, available: false, failed: true })).toBe(false)
    expect(shouldOfferHostedFallback({ ...base, available: false, waitedMs: HOSTED_FALLBACK_AFTER_MS })).toBe(false)
  })
})
