import test from 'node:test'
import assert from 'node:assert/strict'

// Тест-раннер (db.ts) сам подставляет временную SQLite-БД, когда видит *.test.ts.
process.env.TGPAY_API_KEY = 'test_key'
process.env.TGPAY_URL = 'http://tgpay.test'
process.env.TGPAY_RUB_PER_USD = '90'

const { db, nowIso } = await import('../server/db.ts')
const { createTgpayOrder, syncTgpayOrder } = await import('../server/tgpay.ts')

const realFetch = globalThis.fetch
type Mode = 'awaiting_payment' | 'paid' | 'refunded'
let mode: Mode = 'awaiting_payment'
let lastCreateBody: Record<string, any> | null = null

globalThis.fetch = (async (input: any, init?: any) => {
  const url = String(input)
  if (url.endsWith('/api/v1/payments') && (init?.method ?? 'GET') === 'POST') {
    lastCreateBody = JSON.parse(String(init?.body ?? '{}'))
    return new Response(
      JSON.stringify({
        order_id: lastCreateBody?.order_id,
        provider: 'banka_bot',
        external_id: 'pay_test_1',
        payment_url: 'https://pay.banka.bot/test-order',
        payment_status: 'awaiting_payment',
        fulfillment_status: 'pending',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  }
  if (url.includes('/api/v1/payments/')) {
    return new Response(
      JSON.stringify({
        order_id: url.split('/').pop(),
        payment_status: mode,
        fulfillment_status: mode === 'paid' ? 'fulfilled' : mode === 'refunded' ? 'refunded' : 'pending',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )
  }
  throw new Error(`Unexpected fetch: ${url}`)
}) as typeof fetch

const userId = 'tgpay_test_user'
db.prepare(`INSERT INTO users (id, name, email, plan, status, created_at) VALUES (?, 'TG Pay', 'tgpay@test.local', 'free', 'active', ?)`).run(
  userId,
  nowIso(),
)

function balanceTokens(): number {
  const row = db.prepare(`SELECT balance_tokens FROM users WHERE id = ?`).get(userId) as { balance_tokens: number }
  return row.balance_tokens
}

test('tgpay flow: creates RUB order, credits once, suspends on refund', async () => {
  const created = await createTgpayOrder({ userId, purpose: 'wallet_topup', amountUsdCents: 1000 })
  assert.equal(created.currency, 'RUB')
  assert.equal(created.amountMinor, 180000) // $10 × 2 × 90 ₽ = 1800 ₽
  assert.equal(created.paymentUrl, 'https://pay.banka.bot/test-order')

  // Шлюз получил рублёвый счёт BANKA, пользователь и сумма — от сервера, не от клиента
  assert.equal(lastCreateBody?.provider, 'banka_bot')
  assert.equal(lastCreateBody?.currency, 'RUB')
  assert.equal(lastCreateBody?.amount_minor, 180000)
  assert.equal(lastCreateBody?.method, 'sbp')
  assert.ok(Number.isInteger(lastCreateBody?.user_id) && lastCreateBody.user_id > 0)

  // Не оплачен — баланс не меняется
  mode = 'awaiting_payment'
  let order = await syncTgpayOrder(created.orderId, userId)
  assert.equal(order.credited_at, null)
  assert.equal(balanceTokens(), 0)

  // Оплачен → зачисление один раз
  mode = 'paid'
  order = await syncTgpayOrder(created.orderId, userId)
  assert.ok(order.credited_at)
  const afterFirst = balanceTokens()
  assert.ok(afterFirst > 0, 'balance should be credited')

  // Повторная сверка не начисляет второй раз
  order = await syncTgpayOrder(created.orderId, userId)
  assert.equal(balanceTokens(), afterFirst)
  assert.equal(order.revoked_at, null)

  // Чужой пользователь не может смотреть/тянуть заказ
  await assert.rejects(() => syncTgpayOrder(created.orderId, 'someone_else'))

  // Возврат → аккаунт заблокирован, повторно не блокируется
  mode = 'refunded'
  order = await syncTgpayOrder(created.orderId, userId)
  assert.ok(order.revoked_at)
  const status = (db.prepare(`SELECT status FROM users WHERE id = ?`).get(userId) as { status: string }).status
  assert.equal(status, 'suspended')

  globalThis.fetch = realFetch
})
