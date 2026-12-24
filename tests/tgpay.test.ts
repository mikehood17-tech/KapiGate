import test from 'node:test'
import assert from 'node:assert/strict'

import { tgpayRubAmountMinor } from '../server/tgpay.ts'

test('tgpay rub amount: $10 at 90 rub/usd becomes 1800 rub (2x markup)', () => {
  // 1000 центов × 2 × 90 = 180000 копеек = 1800 ₽
  assert.equal(tgpayRubAmountMinor(1000, 90), 180000)
})

test('tgpay rub amount: rounds up to whole kopeck', () => {
  // 333 × 2 × 90.5 = 60273 ровно; 333 × 2 × 90.3 = 60139.8 → 60140
  assert.equal(tgpayRubAmountMinor(333, 90.3), 60140)
  assert.equal(tgpayRubAmountMinor(1, 90.1), 181)
})

test('tgpay rub amount: rejects non-positive or non-finite inputs', () => {
  assert.throws(() => tgpayRubAmountMinor(0, 90))
  assert.throws(() => tgpayRubAmountMinor(-100, 90))
  assert.throws(() => tgpayRubAmountMinor(100, 0))
  assert.throws(() => tgpayRubAmountMinor(Number.NaN, 90))
})
