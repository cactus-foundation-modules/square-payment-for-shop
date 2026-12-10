import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShpOrderDraft } from '@/modules/shop/lib/payments/provider'
import { getSquareSettings, type SquareSettings } from '@/modules/square-payment-for-shop/lib/settings'
import * as db from '@/modules/square-payment-for-shop/lib/db'
import * as sq from '@/modules/square-payment-for-shop/lib/square'
import { squarePaymentProvider } from '@/modules/square-payment-for-shop/lib/provider'

// The fallback for an on-page shop whose card fields would not load: shop asks
// for Square's own page instead (preferRedirect), and createIntent has to hand
// one back through the long-proven hosted path rather than quietly drawing
// fields that are not going to appear.

vi.mock('@/lib/config/env', () => ({ getSiteUrl: () => 'https://shop.example' }))
vi.mock('@/modules/square-payment-for-shop/lib/settings', () => ({ getSquareSettings: vi.fn() }))
vi.mock('@/modules/square-payment-for-shop/lib/db', () => ({
  createSqpPayment: vi.fn(),
  getSqpPaymentByOrderId: vi.fn(),
  updateSqpPayment: vi.fn(),
}))
vi.mock('@/modules/square-payment-for-shop/lib/square', async (importOriginal) => ({
  // The real module for everything the provider only reads (error classes,
  // status helpers); the two calls that would reach Square are stand-ins.
  ...(await importOriginal<typeof import('@/modules/square-payment-for-shop/lib/square')>()),
  createPaymentLink: vi.fn(),
  createOrder: vi.fn(),
}))


const ON_PAGE: SquareSettings = {
  enabled: true,
  paymentDescription: 'Card payment',
  environment: 'sandbox',
  cardEntry: 'on-page',
  walletsEnabled: false,
  applePayDomainAssociation: '',
}

const ORDER: ShpOrderDraft = {
  orderId: '3c1d7a2e-5b4f-4e8a-9c6d-0f1e2d3c4b5a',
  orderNumber: 'SO-2001',
  amount: 1250.5,
  currency: 'GBP',
  customerEmail: 'someone@example.com',
  customerName: 'Someone',
}

beforeEach(() => {
  vi.mocked(getSquareSettings).mockReset().mockResolvedValue(ON_PAGE)
  vi.mocked(db.createSqpPayment).mockReset()
  vi.mocked(db.getSqpPaymentByOrderId).mockReset().mockResolvedValue(null)
  vi.mocked(sq.createPaymentLink).mockReset().mockResolvedValue({
    id: 'plink_1', url: 'https://square.link/u/abc', squareOrderId: 'sqo_link_1',
  })
  vi.mocked(sq.createOrder).mockReset().mockResolvedValue({ id: 'sqo_page_1' })
})

describe('createIntent on an on-page shop', () => {
  it("hands back Square's own page when the shopper asks for it", async () => {
    const intent = await squarePaymentProvider.createIntent({ ...ORDER, preferRedirect: true })

    expect(sq.createPaymentLink).toHaveBeenCalledTimes(1)
    expect(sq.createOrder).not.toHaveBeenCalled()
    // Brought back through the return route, named by the draft id, like any
    // hosted payment.
    expect(vi.mocked(sq.createPaymentLink).mock.calls[0]?.[0]).toMatchObject({
      amount: 125050,
      currency: 'GBP',
      redirectUrl: `https://shop.example/api/m/square-payment-for-shop/return?order=${ORDER.orderId}`,
    })
    // The row carries the link, which is what the webhook and the return route
    // find the payment by.
    expect(db.createSqpPayment).toHaveBeenCalledWith(expect.objectContaining({
      orderId: ORDER.orderId, paymentLinkId: 'plink_1', squareOrderId: 'sqo_link_1',
    }))
    expect(intent).toEqual({ approvalUrl: 'https://square.link/u/abc', providerOrderId: 'sqo_link_1' })
    expect(intent.clientFields).toBeUndefined()
  })

  it('takes the on-page path as before when nothing is asked', async () => {
    const intent = await squarePaymentProvider.createIntent(ORDER)

    expect(sq.createOrder).toHaveBeenCalledTimes(1)
    expect(sq.createPaymentLink).not.toHaveBeenCalled()
    expect(intent.approvalUrl).toBeUndefined()
    expect(intent.clientFields).toEqual({ amount: '1250.50', currency: 'GBP' })
    expect(db.createSqpPayment).toHaveBeenCalledWith(expect.objectContaining({
      orderId: ORDER.orderId, squareOrderId: 'sqo_page_1',
    }))
  })

  it('treats preferRedirect: false as nothing asked', async () => {
    const intent = await squarePaymentProvider.createIntent({ ...ORDER, preferRedirect: false })

    expect(sq.createOrder).toHaveBeenCalledTimes(1)
    expect(sq.createPaymentLink).not.toHaveBeenCalled()
    expect(intent.approvalUrl).toBeUndefined()
  })
})

describe('squarePaymentProvider', () => {
  // Without this the checkout refuses the fallback before writing anything.
  it('declares that it honours the fallback', () => {
    expect(squarePaymentProvider.redirectFallback).toBe(true)
  })
})
