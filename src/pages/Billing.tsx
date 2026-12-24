import { useCustomer } from '../auth/CustomerContext'
import { useToast } from '../components/Toast'
import {
  userApi,
  type BillingConfig,
} from '../auth/userApi'
import { formatUsdBalance, formatUsdExact } from '../../shared/billing'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import './Billing.css'

const FALLBACK_PRESETS = [500, 1000, 2000, 5000]

function formatCountdown(expiresAt: string, now: number) {
  const left = Math.max(0, Date.parse(expiresAt) - now)
  const total = Math.floor(left / 1000)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (days > 0) return `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
}

export function Billing() {
  const { user, refresh } = useCustomer()
  const { toast } = useToast()
  const [config, setConfig] = useState<BillingConfig | null>(null)
  const [amount, setAmount] = useState('')
  const [watchPaymentId, setWatchPaymentId] = useState<string | null>(null)
  const [tgpayOrderId, setTgpayOrderId] = useState<string | null>(null)
  const [tgpayBusy, setTgpayBusy] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const TGPAY_STORAGE_KEY = 'tgpay_pending_order'

  const [now, setNow] = useState(() => Date.now())

  const presets = useMemo(() => config?.presets ?? FALLBACK_PRESETS, [config])
  const minTopupDollars = useMemo(() => (config?.minTopupCents ?? 100) / 100, [config?.minTopupCents])
  const numAmount = Number(amount)
  const isAmountValid = Number.isFinite(numAmount) && numAmount >= minTopupDollars && numAmount <= 100_000
  const isAmountBelowMin = amount.trim() !== '' && Number.isFinite(numAmount) && numAmount < minTopupDollars
  const promoBonusPct = config?.promoBoost?.bonusPct ?? 0
  const promoExpiresAt = config?.promoBoost?.expiresAt ?? null

  useEffect(() => {
    if (!promoExpiresAt) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [promoExpiresAt])

  const bonusUsd = promoBonusPct > 0 && isAmountValid ? Number(((numAmount * promoBonusPct) / 100).toFixed(2)) : 0
  const totalUsdToCredit = isAmountValid ? numAmount + bonusUsd : 0

  const refreshPayments = useCallback(async () => {
    const data = await userApi.billingPayments()
    return data.payments
  }, [])

  useEffect(() => {
    let cancelled = false
    userApi
      .billingConfig()
      .then((billingConfig) => {
        if (cancelled) return
        setConfig(billingConfig)
        const first = billingConfig.presets[0]
        if (first) setAmount(String(first / 100))
      })
      .catch((reason) => {
        toast(reason instanceof Error ? reason.message : 'Could not load billing', 'error')
      })
    return () => {
      cancelled = true
    }
  }, [toast])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const paymentId = params.get('payment')
    const paid = params.get('paid') === '1'
    const canceled = params.get('canceled') === '1'

    const tgpayOrder = params.get('tgpay') || window.localStorage.getItem(TGPAY_STORAGE_KEY)
    if (tgpayOrder) {
      setTgpayOrderId(tgpayOrder)
      setBanner('Оплата через СБП получена — проверяем статус…')
      window.history.replaceState({}, '', '/billing')
      return
    }

    if (canceled || params.get('status') === 'canceled' || params.get('status') === 'failed') {
      toast('Payment canceled', 'info')
      setBanner(null)
      window.history.replaceState({}, '', '/billing')
      return
    }

    if (paid || paymentId) {
      setWatchPaymentId(paymentId)
      setBanner(
        paymentId
          ? 'Payment detected — waiting for blockchain confirmation and automatic credit…'
          : 'Payment received — balance updates after confirmation',
      )
      toast('Payment flow returned — watching for credit…')
      void refresh()
      void refreshPayments().catch(() => undefined)
      window.history.replaceState({}, '', paymentId ? `/billing?payment=${encodeURIComponent(paymentId)}` : '/billing')
    }
  }, [refresh, refreshPayments, toast])

  // Poll only while waiting on a specific payment — one status call, not me+payments spam.
  useEffect(() => {
    if (!watchPaymentId) {
      if (pollRef.current) {
        clearInterval(pollRef.current)
        pollRef.current = null
      }
      return
    }

    let inFlight = false
    const tick = async () => {
      if (inFlight) return
      inFlight = true
      try {
        void refresh()
        const list = await refreshPayments()
        const row = list.find((payment) => payment.id === watchPaymentId || payment.orderId === watchPaymentId)
        if (!row) return
        if (row.uiStatus === 'credited' || row.creditedAt) {
          setBanner(`Credited +$${(row.amountUsd ?? row.amountCents / 100).toFixed(2)}`)
          toast('Balance credited', 'info')
          setWatchPaymentId(null)
          void refresh()
        } else if (row.uiStatus === 'confirming') {
          setBanner('Waiting blockchain confirmations…')
        } else if (row.uiStatus === 'failed' || row.uiStatus === 'expired') {
          setBanner(row.statusLabel)
          setWatchPaymentId(null)
        }
      } catch {
        // keep polling quietly
      } finally {
        inFlight = false
      }
    }

    void tick()
    void refresh()
    pollRef.current = setInterval(() => {
      void tick()
    }, 1_000)
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
      pollRef.current = null
    }
  }, [refresh, refreshPayments, toast, watchPaymentId])

  // TG-PAY: сверяем статус заказа у шлюза, пока он не оплачен или не закрыт.
  useEffect(() => {
    if (!tgpayOrderId) return
    let stopped = false
    const finish = () => {
      window.localStorage.removeItem(TGPAY_STORAGE_KEY)
      setTgpayOrderId(null)
    }
    const tick = async () => {
      try {
        const { order } = await userApi.tgpayOrder(tgpayOrderId)
        if (stopped) return
        if (order.credited_at) {
          setBanner(
            order.purpose === 'subscription'
              ? 'Подписка активирована'
              : order.purpose === 'rpm'
                ? 'RPM-план активирован'
                : `Зачислено: +$${(order.price_usd_cents / 100).toFixed(2)}`,
          )
          toast(order.purpose === 'wallet_topup' ? 'Баланс пополнен' : 'Оплата получена', 'info')
          finish()
          void refresh()
        } else if (['refunded', 'failed', 'canceled', 'expired'].includes(order.payment_status)) {
          setBanner(`Платёж не завершён: ${order.payment_status}`)
          finish()
        } else if (order.created_at && Date.now() - Date.parse(order.created_at) > 30 * 60 * 1000) {
          setBanner('Время ожидания оплаты истекло')
          finish()
        }
      } catch {
        // keep polling quietly
      }
    }
    void tick()
    const timer = window.setInterval(() => void tick(), 3000)
    return () => {
      stopped = true
      window.clearInterval(timer)
    }
  }, [tgpayOrderId, refresh, toast])

  const handleTgpayPay = async () => {
    if (!isAmountValid || tgpayBusy) return
    setTgpayBusy(true)
    try {
      const { order } = await userApi.tgpayCreateOrder({
        purpose: 'wallet_topup',
        amountUsdCents: Math.round(numAmount * 100),
      })
      window.localStorage.setItem(TGPAY_STORAGE_KEY, order.orderId)
      if (order.paymentUrl) {
        window.location.href = order.paymentUrl
        return
      }
      setBanner(`Счёт создан на ${(order.amountMinor / 100).toFixed(0)} ₽ — ссылка на оплату не получена`)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Не удалось создать платёж', 'error')
    } finally {
      setTgpayBusy(false)
    }
  }

  return (
    <div className="page billing-page">
      {banner ? (
        <div className="billing-banner" role="status">
          <span className="billing-banner-dot" />
          <strong>Статус платежа</strong>
          <span>{banner}</span>
        </div>
      ) : null}

      <div className="billing-layout">
        <section className="card billing-main-card">
          {/* Futuristic Wallet Status Bar */}
          <div className="topup-wallet-bar">
            <div className="topup-wallet-meta">
              <span className="topup-wallet-tag">
                <span className="live-pulse-dot" /> Текущий баланс
              </span>
              <div className="topup-wallet-amount">
                <strong>{formatUsdBalance(user.balanceTokens)}</strong>
              </div>
            </div>
          </div>

          {/* Amount Selection */}
          <div className="topup-card-section">
            <div className="section-block-header">
              <h2>Сумма (USD)</h2>
            </div>

            <div className="amount-input-group">
              <span className="amount-currency-symbol">$</span>
              <input
                type="number"
                inputMode="decimal"
                min={minTopupDollars}
                max={100000}
                step="any"
                placeholder={String(minTopupDollars)}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={`amount-custom-input ${isAmountBelowMin ? 'is-invalid' : ''}`}
                aria-label="Top-up amount in USD"
              />
              <span className="amount-currency-tag">USD</span>
            </div>

            {isAmountBelowMin ? (
              <p className="amount-warn-hint" role="alert">
                ⚠️ Minimum top-up is ${minTopupDollars.toFixed(2)}
              </p>
            ) : null}

            <div className="amount-grid">
              {presets.map((cents) => {
                const dollars = cents / 100
                const label = Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`
                return (
                  <button
                    key={cents}
                    type="button"
                    className={`amount-chip ${Number(amount) === dollars ? 'is-active' : ''}`}
                    onClick={() => setAmount(String(dollars))}
                  >
                    {label}
                  </button>
                )
              })}
            </div>

            {promoBonusPct > 0 && isAmountValid ? (
              <div className="promo-topup-bonus" role="status">
                <div className="promo-bonus-copy">
                  <span>
                    <strong>Промо-бонус активен</strong>: +{promoBonusPct}% extra balance added automatically.
                    <em>+{formatUsdExact(bonusUsd)} bonus = {formatUsdExact(totalUsdToCredit)} total</em>
                  </span>
                </div>
                {promoExpiresAt ? (
                  <small className="promo-bonus-timer">
                    Ends in {formatCountdown(promoExpiresAt, now)}
                  </small>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Payment Method */}
          <div className="topup-card-section">
            <h2>Способ оплаты</h2>
            <div className="method-grid">
              <button type="button" className="method-card is-active" title="Оплата в рублях через СБП (BANKA)">
                <div className="method-info">
                  <span className="rpm-method-title">СБП / карта РФ — оплата в ₽</span>
                  <small>
                    {isAmountValid
                      ? `К оплате: $${numAmount.toFixed(2)} × 2 × курс ₽ (комиссия включена)`
                      : 'Оплата в рублях, сумма пересчитывается по курсу шлюза'}
                  </small>
                </div>
              </button>
              <button
                type="button"
                className="method-card"
                disabled
                title="Crypto payments are currently disabled"
                style={{ opacity: 0.5, cursor: 'not-allowed' }}
              >
                <div className="method-info">
                  <span className="rpm-method-title">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9.5" />
                      <path d="M8.5 8h4.5a2 2 0 0 1 0 4H8.5m0 0H14a2 2 0 0 1 0 4H8.5" />
                      <path d="M8.5 6.5v11" />
                      <path d="M11 5v2m0 10v2m3-14v2m0 10v2" />
                    </svg>
                    Криптошлюз (отключён)
                  </span>
                  <small>Оплата отключена — настройте криптошлюз</small>
                </div>
              </button>
              <button
                type="button"
                className="method-card"
                disabled
                title="Card payments are currently disabled"
                style={{ opacity: 0.5, cursor: 'not-allowed' }}
              >
                <div className="method-info">
                  <span className="rpm-method-title">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="2" y="5" width="20" height="14" rx="2" />
                      <line x1="2" y1="10" x2="22" y2="10" />
                    </svg>
                    Карта / Pay (отключено)
                  </span>
                  <small>Оплата отключена — настройте карточный шлюз</small>
                </div>
              </button>
            </div>
          </div>

          <button
            className="btn btn-primary btn-lg pay-btn"
            type="button"
            disabled={!isAmountValid || tgpayBusy || Boolean(tgpayOrderId)}
            onClick={() => void handleTgpayPay()}
          >
            {tgpayBusy ? 'Создаём счёт…' : tgpayOrderId ? 'Проверяем оплату…' : 'Оплатить в ₽ через СБП'}
          </button>
        </section>
      </div>
    </div>
  )
}
