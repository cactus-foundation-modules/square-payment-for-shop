// What Square charged to take each order's card payment, for shop's Reports >
// Profits - contributed to shop's `shop.order-costs` point as 'fee' entries, so
// the report takes them off profit without counting them as the order's costs
// (an order with a card fee and no purchase order is still uncosted).
//
// The figure is the one Square reports on the payment (`processing_fee`), never
// a rate card: a foreign or business card is charged more than a UK debit card,
// and only Square knows which the customer used. Square's processing fees carry
// no VAT, so the amount is already net, as the contract asks.
//
// Square is asked once per report for every payment in the window the orders
// span (a hundred to a page), then once each for any payment the list did not
// answer for - capped, so a report can never turn into hundreds of calls. A
// payment Square has not yet assessed has no fee to report and is left out
// until it has one. If Square cannot be reached the provider throws, and shop
// says the Square figures are missing rather than overstating profit.
//
// Server-only. Nothing here imports '@/modules/shop/...'; the types are restated.
import { prisma } from '@/lib/db/prisma'
import { getPaymentFee, listPaymentFees, type SqPaymentFee } from '@/modules/square-payment-for-shop/lib/square'

export type OrderForCost = { id: string; orderNumber: string }
export type OrderCost = {
  ref: string; label?: string; path?: string; status?: string; invoicedOn?: string
  amount: number; basis: 'billed' | 'ordered'; kind?: 'goods' | 'fee'
}

const SINGLE_LOOKUPS = 40
const PARALLEL = 5

export async function squareOrderCosts(orders: OrderForCost[]): Promise<Record<string, OrderCost[]>> {
  if (orders.length === 0) return {}

  const rows = await prisma.$queryRaw<Array<{ order_id: string; payment_id: string; currency: string; created_at: Date }>>`
    SELECT "order_id", "payment_id", "currency", "created_at"
    FROM "sqp_payments"
    WHERE "order_id" = ANY(${orders.map((o) => o.id)}::text[])
      AND "status" = 'COMPLETED' AND "payment_id" IS NOT NULL
    ORDER BY "created_at"
  `
  if (rows.length === 0) return {}

  // Our row is made when checkout starts; Square's payment a little later (or,
  // for a payment taken against an old unpaid order, whenever the link was
  // used). Generous margins either side, and anything still missed is looked
  // up on its own below.
  const first = Math.min(...rows.map((r) => r.created_at.getTime()))
  const last = Math.max(...rows.map((r) => r.created_at.getTime()))
  const now = Date.now()
  const { fees } = await listPaymentFees({
    beginTime: new Date(first - 60 * 60 * 1000).toISOString(),
    endTime: new Date(Math.min(now, last + 3 * 24 * 60 * 60 * 1000)).toISOString(),
  })

  const missing = [...new Set(rows.map((r) => r.payment_id).filter((id) => !fees.has(id)))].slice(0, SINGLE_LOOKUPS)
  for (let i = 0; i < missing.length; i += PARALLEL) {
    const batch = missing.slice(i, i + PARALLEL)
    const got = await Promise.all(batch.map((id) => getPaymentFee(id)))
    got.forEach((fee) => { if (fee) fees.set(fee.paymentId, fee) })
  }

  const out: Record<string, OrderCost[]> = {}
  for (const r of rows) {
    const fee: SqPaymentFee | undefined = fees.get(r.payment_id)
    // A fee in another currency would need a rate only Square's payout knows.
    if (!fee || fee.currency.toUpperCase() !== r.currency.toUpperCase()) continue
    const list = (out[r.order_id] ??= [])
    list.push({
      ref: list.length === 0 ? 'Card fee' : `Card fee ${list.length + 1}`,
      label: 'Square',
      status: fee.card ?? undefined,
      invoicedOn: fee.effectiveOn ?? undefined,
      amount: fee.fee / 100,
      basis: 'billed',
      kind: 'fee',
    })
  }
  return out
}
