import { describe, expect, it } from 'vitest'
import { mapPaymentFee } from './square'

describe('mapPaymentFee', () => {
  it('reads the fee Square charged, with the card it was charged on', () => {
    // DW000329 on Deskwell: £2,613.60 on a UK Visa debit, keyed online.
    expect(mapPaymentFee({
      id: 'pay_1',
      processing_fee: [{ effective_at: '2026-12-10T22:51:09.000Z', type: 'INITIAL', amount_money: { amount: 3684, currency: 'GBP' } }],
      card_details: { card: { card_brand: 'VISA', card_type: 'DEBIT' } },
    })).toEqual({ paymentId: 'pay_1', fee: 3684, currency: 'GBP', effectiveOn: '2026-12-10', card: 'Visa debit' })
  })

  it('adds adjustments to the initial fee and dates it by the latest', () => {
    const fee = mapPaymentFee({
      id: 'pay_2',
      processing_fee: [
        { effective_at: '2026-12-01T10:00:00Z', type: 'INITIAL', amount_money: { amount: 500, currency: 'GBP' } },
        { effective_at: '2026-12-03T10:00:00Z', type: 'ADJUSTMENT', amount_money: { amount: -120, currency: 'GBP' } },
      ],
      card_details: { card: { card_brand: 'AMERICAN_EXPRESS', card_type: 'CREDIT' } },
    })
    expect(fee).toMatchObject({ fee: 380, effectiveOn: '2026-12-03', card: 'American Express credit' })
  })

  it('has nothing to say before Square has assessed the fee', () => {
    expect(mapPaymentFee({ id: 'pay_3' })).toBeNull()
    expect(mapPaymentFee({ id: 'pay_3', processing_fee: [] })).toBeNull()
  })

  it('leaves out a card type Square does not know', () => {
    expect(mapPaymentFee({
      id: 'pay_4',
      processing_fee: [{ amount_money: { amount: 25, currency: 'GBP' } }],
      card_details: { card: { card_brand: 'MASTERCARD', card_type: 'UNKNOWN_CARD_TYPE' } },
    })).toMatchObject({ card: 'Mastercard', effectiveOn: null })
  })
})
