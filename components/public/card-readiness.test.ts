import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCardReadiness } from '@/modules/square-payment-for-shop/components/public/card-readiness'

afterEach(() => { vi.useRealTimers() })

describe('createCardReadiness', () => {
  it('answers at once when the form is already built', async () => {
    const r = createCardReadiness()
    r.markReady()
    await expect(r.wait(10)).resolves.toEqual({ state: 'ready' })
  })

  it('holds a press until the form finishes building', async () => {
    vi.useFakeTimers()
    const r = createCardReadiness()
    const outcome = r.wait(10_000)
    await vi.advanceTimersByTimeAsync(2_000)
    r.markReady()
    await expect(outcome).resolves.toEqual({ state: 'ready' })
  })

  it('passes on why the form could not be built', async () => {
    const r = createCardReadiness()
    const outcome = r.wait(10_000)
    r.markFailed('The card payment form could not be loaded.')
    await expect(outcome).resolves.toEqual({ state: 'failed', message: 'The card payment form could not be loaded.' })
  })

  it('gives up after the time allowed', async () => {
    vi.useFakeTimers()
    const r = createCardReadiness()
    const outcome = r.wait(5_000)
    await vi.advanceTimersByTimeAsync(5_000)
    await expect(outcome).resolves.toEqual({ state: 'timeout' })
    // And a late build afterwards does not trip over the waiter that left.
    expect(() => r.markReady()).not.toThrow()
  })

  it('goes back to waiting once reset for a rebuild', async () => {
    vi.useFakeTimers()
    const r = createCardReadiness()
    r.markReady()
    r.reset()
    const outcome = r.wait(1_000)
    await vi.advanceTimersByTimeAsync(1_000)
    await expect(outcome).resolves.toEqual({ state: 'timeout' })
  })
})
