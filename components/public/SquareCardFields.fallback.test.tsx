// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { ShopCheckoutPaymentFieldsProps } from '@/modules/shop/components/public/checkout-payment-fields'
import { HOSTED_FALLBACK_AFTER_MS } from '@/modules/square-payment-for-shop/components/public/hosted-fallback'

// The component itself, with Square's script behaving the three ways it can: it
// never arrives, it refuses to load, or it turns up late. This is the journey a
// shopper is on when the card form does not appear, and the one thing it must
// never do is leave them with nowhere to go.

const sdk = vi.hoisted(() => ({ load: vi.fn<(environment: string) => Promise<void>>() }))

vi.mock('@/modules/square-payment-for-shop/components/public/square-sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/modules/square-payment-for-shop/components/public/square-sdk')>()),
  loadSquareSdk: sdk.load,
}))

const { SquareCardFields } = await import('@/modules/square-payment-for-shop/components/public/SquareCardFields')

const PAYER: ShopCheckoutPaymentFieldsProps['payer'] = {
  email: 'someone@example.com',
  name: 'Some One',
  address: { firstName: 'Some', lastName: 'One', line1: '1 High Street', city: 'Town', postcode: 'AB1 2CD', country: 'GB' },
}
const CONFIG = { applicationId: 'app-1', locationId: 'loc-1', environment: 'sandbox' }

type Submit = (config: Record<string, unknown>) => Promise<unknown>

let root: Root | null = null
let container: HTMLDivElement

async function mount(props: Partial<ShopCheckoutPaymentFieldsProps> = {}): Promise<{ submit: () => Submit | null }> {
  let submit: Submit | null = null
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root!.render(
      <SquareCardFields
        config={CONFIG}
        payer={PAYER}
        onError={() => {}}
        registerSubmit={(fn) => { submit = fn }}
        {...props}
      />,
    )
  })
  return { submit: () => submit }
}

function fallbackButton(): HTMLButtonElement | null {
  return Array.from(container.querySelectorAll('button')).find((b) => /Square/.test(b.textContent ?? '')) ?? null
}

beforeAll(() => {
  ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true
})

beforeEach(() => {
  vi.useFakeTimers()
  sdk.load.mockReset()
})

afterEach(async () => {
  await act(async () => { root?.unmount() })
  root = null
  container.remove()
  vi.useRealTimers()
})

describe('SquareCardFields when the card form does not appear', () => {
  it('offers Square\'s own page once the form has been loading too long, and not before', async () => {
    sdk.load.mockReturnValue(new Promise<void>(() => {})) // never arrives
    const payOnProviderPage = vi.fn(async () => {})
    await mount({ payOnProviderPage })

    expect(container.textContent).toContain('Loading the card form')
    expect(fallbackButton()).toBeNull()

    await act(async () => { await vi.advanceTimersByTimeAsync(HOSTED_FALLBACK_AFTER_MS - 1) })
    expect(fallbackButton()).toBeNull()

    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    const button = fallbackButton()
    expect(button).not.toBeNull()
    expect(button!.textContent).toBe("Pay on Square's secure page instead")

    await act(async () => { button!.click() })
    expect(payOnProviderPage).toHaveBeenCalledTimes(1)
    // A refusal leaves the page where it was, so the button has to be
    // pressable again.
    expect(fallbackButton()!.disabled).toBe(false)
  })

  it('holds the button down while the handover is being asked for', async () => {
    sdk.load.mockReturnValue(new Promise<void>(() => {}))
    let finish: () => void = () => {}
    const payOnProviderPage = vi.fn(() => new Promise<void>((resolve) => { finish = resolve }))
    await mount({ payOnProviderPage })
    await act(async () => { await vi.advanceTimersByTimeAsync(HOSTED_FALLBACK_AFTER_MS) })

    await act(async () => { fallbackButton()!.click() })
    expect(fallbackButton()!.disabled).toBe(true)
    expect(fallbackButton()!.textContent).toBe('Taking you to Square…')

    await act(async () => { finish() })
    expect(fallbackButton()!.disabled).toBe(false)
  })

  it('offers it straight away when Square\'s script refuses to load, and stops saying "Loading"', async () => {
    sdk.load.mockRejectedValue(new Error('The card payment form could not be loaded.'))
    const onError = vi.fn()
    await mount({ payOnProviderPage: async () => {}, onError })

    expect(fallbackButton()).not.toBeNull()
    expect(container.textContent).toContain('The card form could not be loaded.')
    expect(container.textContent).not.toContain('Loading the card form')
    expect(onError).toHaveBeenCalledWith('The card payment form could not be loaded.')
  })

  it('offers nothing on a checkout that cannot hand over', async () => {
    sdk.load.mockReturnValue(new Promise<void>(() => {}))
    await mount()
    await act(async () => { await vi.advanceTimersByTimeAsync(HOSTED_FALLBACK_AFTER_MS * 3) })
    expect(fallbackButton()).toBeNull()
  })

  // The press that started all this: "Place order" while the form is still
  // loading. It waits, and then says something the shopper can act on.
  it('makes "Place order" wait for the form, then points at the way out', async () => {
    sdk.load.mockReturnValue(new Promise<void>(() => {}))
    const { submit } = await mount({ payOnProviderPage: async () => {} })

    let message: string | null = null
    let settled = false
    void submit()!({ amount: '10.00', currency: 'GBP' }).catch((err: Error) => { message = err.message }).finally(() => { settled = true })

    await act(async () => { await vi.advanceTimersByTimeAsync(14_000) })
    expect(settled).toBe(false) // still waiting, not refused on the spot

    await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
    expect(settled).toBe(true)
    expect(message).toMatch(/pay on Square's secure page instead/)
    expect(message).not.toMatch(/not ready yet/)
  })

  it('says why straight away when the form has already failed to build', async () => {
    sdk.load.mockRejectedValue(new Error('The card payment form could not be loaded.'))
    const { submit } = await mount({ payOnProviderPage: async () => {} })
    await expect(submit()!({ amount: '10.00', currency: 'GBP' })).rejects.toThrow('The card payment form could not be loaded.')
  })
})
