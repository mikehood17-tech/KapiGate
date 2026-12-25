import { randomUUID } from 'node:crypto'
import { db, getMinTopupCents, nowIso } from './db.js'
import { creditWalletBalance } from './wallet.js'
import { activateSubscription, getSubscriptionPlan } from './subscriptions.js'
import { getRpmCatalog, upgradeUserRpm } from './rpmPlans.js'

// Серверный слой оплаты через TG-PAY (unified_payment_gateway).
// Шлюз выставляет RUB-счёт (BANKA: СБП/карта). KapiGate сверяет статус
// опросом GET /api/v1/payments/{order_id} и сам выдаёт товар идемпотентно.

export type TgpayPurpose = 'wallet_topup' | 'subscription' | 'rpm'

export type TgpayOrderRow = {
  order_id: string
  user_id: string
  purpose: TgpayPurpose
  product_code: string
  product_rpm: number | null
  price_usd_cents: number
  rub_per_usd: number
  amount_minor: number
  currency: string
  provider: string
  method: string
  payment_url: string | null
  external_id: string | null
  payment_status: string
  fulfillment_status: string
  credited_at: string | null
  revoked_at: string | null
  created_at: string
  updated_at: string
}

const DEFAULT_RUB_PER_USD = 90
const MARKUP_MULTIPLIER = 2 // +100% к цене сайта, комиссия на покупателе

/**
 * Цена в RUB: ceil(цена_USD × 2 × курс × 100) копеек.
 * priceUsdCents — цена сайта в центах, поэтому формула сокращается до
 * ceil(priceUsdCents × 2 × rubric) — уже в копейках.
 */
export function tgpayRubAmountMinor(priceUsdCents: number, rubPerUsd: number): number {
  if (!Number.isFinite(priceUsdCents) || priceUsdCents <= 0) throw new Error('Invalid price')
  if (!Number.isFinite(rubPerUsd) || rubPerUsd <= 0) throw new Error('Invalid RUB rate')
  return Math.ceil(priceUsdCents * MARKUP_MULTIPLIER * rubPerUsd)
}

function rubPerUsd(): number {
  const raw = Number(process.env.TGPAY_RUB_PER_USD)
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_RUB_PER_USD
}

function gatewayUrl(): string {
  return (process.env.TGPAY_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')
}

function gatewayKey(): string {
  return process.env.TGPAY_API_KEY || ''
}

let schemaReady = false
function ensureTgpaySchema() {
  if (schemaReady) return
  db.exec(`
    CREATE TABLE IF NOT EXISTS tgpay_orders (
      order_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      purpose TEXT NOT NULL,
      product_code TEXT NOT NULL,
      product_rpm INTEGER,
      price_usd_cents INTEGER NOT NULL,
      rub_per_usd REAL NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'RUB',
      provider TEXT NOT NULL DEFAULT 'banka_bot',
      method TEXT NOT NULL DEFAULT 'sbp',
      payment_url TEXT,
      external_id TEXT,
      payment_status TEXT NOT NULL DEFAULT 'created',
      fulfillment_status TEXT NOT NULL DEFAULT 'pending',
      credited_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tgpay_orders_user ON tgpay_orders(user_id, created_at);
  `)
  schemaReady = true
}

function tgpayAuthHeaders(): Record<string, string> {
  const key = gatewayKey()
  if (!key) throw new Error('Приём платежей TG-PAY не настроен')
  return { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
}

async function gatewayFetch(path: string, init?: { method?: string; body?: unknown }): Promise<Record<string, any>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const res = await fetch(`${gatewayUrl()}${path}`, {
      method: init?.method ?? 'GET',
      headers: tgpayAuthHeaders(),
      body: init?.body ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    })
    const text = await res.text()
    let json: any = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    if (!res.ok) {
      const detail = json?.detail ?? json?.error ?? text ?? `HTTP ${res.status}`
      throw new Error(`Платёжный шлюз: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`)
    }
    return json ?? {}
  } finally {
    clearTimeout(timer)
  }
}

function numericTelegramId(userId: string): number {
  let hash = 2166136261
  for (let i = 0; i < userId.length; i += 1) {
    hash ^= userId.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) % 2000000000 + 1
}

type ResolvedProduct = { priceUsdCents: number; rpm: number | null; description: string; productCode: string }

function resolveProduct(purpose: TgpayPurpose, productCode: string | undefined, amountUsdCents: number | undefined): ResolvedProduct {
  if (purpose === 'wallet_topup') {
    const cents = Math.floor(Number(amountUsdCents))
    const min = getMinTopupCents()
    if (!Number.isFinite(cents) || cents < min) throw new Error(`Минимальная сумма пополнения — $${(min / 100).toFixed(2)}`)
    return { priceUsdCents: cents, rpm: null, description: 'Пополнение кошелька KAPI key', productCode: 'wallet_topup' }
  }
  if (purpose === 'subscription') {
    const key = String(productCode || '').trim()
    const plan = key ? getSubscriptionPlan(key as any) : null
    if (!plan || !(plan.priceCents > 0)) throw new Error('Тариф не найден')
    return { priceUsdCents: Math.floor(plan.priceCents), rpm: null, description: `Подписка KAPI key: ${key}`, productCode: key }
  }
  if (purpose === 'rpm') {
    const key = String(productCode || '').trim()
    const plan = getRpmCatalog().find((row) => row.key === key && row.enabled && row.priceCents > 0)
    if (!plan) throw new Error('RPM-план не найден')
    return { priceUsdCents: Math.floor(plan.priceCents), rpm: plan.rpm, description: `RPM-план KAPI key: ${plan.rpm} RPM`, productCode: key }
  }
  throw new Error('Неизвестный тип платежа')
}

export async function createTgpayOrder(input: {
  userId: string
  purpose: string
  productCode?: string
  amountUsdCents?: number
}): Promise<{ orderId: string; paymentUrl: string | null; amountMinor: number; currency: string }> {
  ensureTgpaySchema()
  const purpose = input.purpose as TgpayPurpose
  const product = resolveProduct(purpose, input.productCode, input.amountUsdCents)
  const rate = rubPerUsd()
  const amountMinor = tgpayRubAmountMinor(product.priceUsdCents, rate)
  const orderId = `kg_${purpose}_${randomUUID().replace(/-/g, '').slice(0, 16)}`
  const now = nowIso()

  const created = await gatewayFetch('/api/v1/payments', {
    method: 'POST',
    body: {
      order_id: orderId,
      user_id: numericTelegramId(input.userId),
      product_code: product.productCode,
      provider: 'banka_bot',
      amount_minor: amountMinor,
      currency: 'RUB',
      description: product.description,
      method: 'sbp',
    },
  })

  db.prepare(
    `INSERT INTO tgpay_orders
     (order_id, user_id, purpose, product_code, product_rpm, price_usd_cents, rub_per_usd, amount_minor, currency,
      provider, method, payment_url, external_id, payment_status, fulfillment_status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'RUB', 'banka_bot', 'sbp', ?, ?, ?, 'pending', ?, ?)`,
  ).run(
    orderId,
    input.userId,
    purpose,
    product.productCode,
    product.rpm,
    product.priceUsdCents,
    rate,
    amountMinor,
    created.payment_url ?? null,
    created.external_id ?? null,
    String(created.payment_status ?? 'created'),
    now,
    now,
  )

  return { orderId, paymentUrl: created.payment_url ?? null, amountMinor, currency: 'RUB' }
}

function getRow(orderId: string, userId?: string): TgpayOrderRow | undefined {
  ensureTgpaySchema()
  const row = db.prepare(`SELECT * FROM tgpay_orders WHERE order_id = ?`).get(orderId) as TgpayOrderRow | undefined
  if (!row) return undefined
  if (userId && row.user_id !== userId) return undefined
  return row
}

function grantOrder(row: TgpayOrderRow) {
  if (row.purpose === 'wallet_topup') {
    creditWalletBalance({
      userId: row.user_id,
      amountCents: row.price_usd_cents,
      note: `Пополнение через TG-PAY (${row.amount_minor / 100} ₽)`,
      sourceRef: row.order_id,
    })
  } else if (row.purpose === 'subscription') {
    activateSubscription({
      userId: row.user_id,
      planKey: row.product_code,
      source: 'purchase',
      sourceRef: row.order_id,
      priceCents: row.price_usd_cents,
    })
  } else if (row.purpose === 'rpm') {
    upgradeUserRpm(row.user_id, {
      rpm: Number(row.product_rpm ?? 0),
      amountCents: row.price_usd_cents,
      provider: 'tgpay',
      paymentId: row.external_id ?? undefined,
      orderId: row.order_id,
    })
  }
}

function revokeOrder(row: TgpayOrderRow) {
  // Возврат/чарджбэк: блокируем аккаунт до ручного разбора.
  db.prepare(`UPDATE users SET status = 'suspended' WHERE id = ?`).run(row.user_id)
  db.prepare(`UPDATE tgpay_orders SET revoked_at = ?, updated_at = ? WHERE order_id = ?`).run(nowIso(), nowIso(), row.order_id)
}

export async function syncTgpayOrder(orderId: string, userId?: string): Promise<TgpayOrderRow> {
  const row = getRow(orderId, userId)
  if (!row) throw new Error('Заказ не найден')

  const remote = await gatewayFetch(`/api/v1/payments/${encodeURIComponent(orderId)}`)
  const paymentStatus = String(remote.payment_status ?? row.payment_status)
  const fulfillmentStatus = String(remote.fulfillment_status ?? row.fulfillment_status)

  db.prepare(`UPDATE tgpay_orders SET payment_status = ?, fulfillment_status = ?, updated_at = ? WHERE order_id = ?`).run(
    paymentStatus,
    fulfillmentStatus,
    nowIso(),
    orderId,
  )
  const fresh = getRow(orderId, userId)!

  if (paymentStatus === 'paid' && !fresh.credited_at) {
    db.transaction(() => {
      const current = getRow(orderId)!
      if (current.credited_at) return
      grantOrder(current)
      db.prepare(`UPDATE tgpay_orders SET credited_at = ?, updated_at = ? WHERE order_id = ?`).run(nowIso(), nowIso(), orderId)
    })()
  } else if (paymentStatus === 'refunded' && fresh.credited_at && !fresh.revoked_at) {
    db.transaction(() => {
      revokeOrder(getRow(orderId)!)
    })()
  }

  return getRow(orderId, userId)!
}

export function listTgpayOrders(userId: string, limit = 20): TgpayOrderRow[] {
  ensureTgpaySchema()
  return db
    .prepare(`SELECT * FROM tgpay_orders WHERE user_id = ? ORDER BY datetime(created_at) DESC LIMIT ?`)
    .all(userId, limit) as TgpayOrderRow[]
}

export function listAllTgpayOrders(limit = 100): Array<TgpayOrderRow & { user_email: string | null; user_name: string | null; user_status: string | null }> {
  ensureTgpaySchema()
  return db
    .prepare(
      `SELECT o.*, u.email AS user_email, u.name AS user_name, u.status AS user_status
       FROM tgpay_orders o
       LEFT JOIN users u ON u.id = o.user_id
       ORDER BY datetime(o.created_at) DESC
       LIMIT ?`,
    )
    .all(Math.max(1, Math.min(500, Math.floor(limit)))) as Array<
    TgpayOrderRow & { user_email: string | null; user_name: string | null; user_status: string | null }
  >
}

/**
 * Фоновая сверка: неоплаченные заказы за сутки и оплаченные за 7 дней
 * (чтобы поймать возврат/чарджбэк и заблокировать аккаунт).
 */
export function startTgpaySyncJob(intervalMs = 30_000) {
  if (!gatewayKey()) return null
  const tick = async () => {
    try {
      ensureTgpaySchema()
      const rows = db
        .prepare(
          `SELECT order_id FROM tgpay_orders
           WHERE revoked_at IS NULL
             AND ((credited_at IS NULL AND datetime(created_at) >= datetime('now', '-1 day'))
               OR (credited_at IS NOT NULL AND datetime(created_at) >= datetime('now', '-7 days')))
           ORDER BY datetime(created_at) DESC LIMIT 50`,
        )
        .all() as Array<{ order_id: string }>
      for (const row of rows) {
        try {
          await syncTgpayOrder(row.order_id)
        } catch {
          // шлюз недоступен — попробуем на следующем тике
        }
      }
    } catch {
      // не роняем сервер
    }
  }
  const timer = setInterval(() => void tick(), intervalMs)
  timer.unref?.()
  return timer
}
