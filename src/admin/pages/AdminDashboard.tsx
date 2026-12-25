import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { adminApi } from '../api'
import type { AdminOverview } from '../types'
import {
  AdminPageHeader,
  formatNumber,
} from '../AdminShared'
import { SpendChart } from '../../components/SpendChart'
import { IconPulse, IconTicket, IconUsers, IconWallet } from '../Icons'
import './AdminPages.css'

export function AdminDashboard() {
  const [data, setData] = useState<AdminOverview | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    adminApi
      .overview()
      .then(setData)
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Unable to load overview'))
  }, [])

  if (!data) {
    return (
      <div className="admin-page">
        <div className="admin-empty-state">
          <strong>{error || 'Loading control plane…'}</strong>
        </div>
      </div>
    )
  }

  const apinexKey = data.providerKeys?.find((k) => k.provider === 'apinex') || data.providerKeys?.[0]
  const balanceUsd = apinexKey?.balanceUsd != null ? apinexKey.balanceUsd : (apinexKey?.balanceUsdCents ? apinexKey.balanceUsdCents / 100 : 0)
  const balanceUsdFormatted = `$${Number(balanceUsd).toFixed(2)}`

  let subTokensFormatted = '0 tok'
  if (apinexKey?.subscriptionTokensRemaining != null) {
    const tokens = apinexKey.subscriptionTokensRemaining
    if (tokens >= 1_000_000_000) {
      subTokensFormatted = `${(Math.floor(tokens / 10_000_000) / 100).toFixed(2)}B tok`
    } else {
      subTokensFormatted = `${(tokens / 1_000_000).toFixed(1)}M tok`
    }
  } else if (apinexKey?.subscriptionPlan) {
    subTokensFormatted = apinexKey.subscriptionPlan
  } else {
    subTokensFormatted = '—'
  }

  const rpmValue = apinexKey?.rpm ?? 5
  const rpmPlan = apinexKey?.rpmPlan ?? 'free'

  return (
    <div className="admin-page">
      <AdminPageHeader
        title="Дашборд"
        description="Пользователи, расходы, ключи и доступность запросов."
        actions={
          <Link className="btn btn-primary" to="/admin/users">
            Пользователи
          </Link>
        }
      />

      {/* 3 cards in one row on desktop, stacked on mobile: APInex USD Balance, Subscription Tokens, and RPM */}
      <section className="admin-overview-hero-grid">
        <article className="admin-stat-card">
          <div className="admin-stat-label">
            <IconWallet size={16} />
            <span>Баланс APInex</span>
          </div>
          <strong className="provider-balance">{balanceUsdFormatted}</strong>
          <small>{apinexKey ? 'Available USD wallet' : 'Ключ не настроен'}</small>
          <div style={{ marginTop: 12 }}>
            <a
              href="https://apinex.bond/billing"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, width: '100%', justifyContent: 'center' }}
            >
              Пополнить ↗
            </a>
          </div>
        </article>

        <article className="admin-stat-card">
          <div className="admin-stat-label">
            <IconTicket size={16} />
            <span>Баланс подписки</span>
          </div>
          <strong className="provider-balance">{subTokensFormatted}</strong>
          <small>{apinexKey?.subscriptionPlan ? apinexKey.subscriptionPlan : 'Осталось токенов'}</small>
          <div style={{ marginTop: 12 }}>
            <a
              href="https://apinex.bond/subscriptions"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, width: '100%', justifyContent: 'center' }}
            >
              Подписки ↗
            </a>
          </div>
        </article>

        <article className="admin-stat-card">
          <div className="admin-stat-label">
            <IconPulse size={16} />
            <span>RPM</span>
          </div>
          <strong className="provider-balance">{rpmValue} RPM</strong>
          <small>{`Лимит запросов (${rpmPlan})`}</small>
          <div style={{ marginTop: 12 }}>
            <a
              href="https://apinex.bond/rpm"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, width: '100%', justifyContent: 'center' }}
            >
              Увеличить RPM ↗
            </a>
          </div>
        </article>
      </section>

      <section className="admin-stat-grid">
        <article className="admin-stat-card">
          <div className="admin-stat-label">
            <IconPulse size={16} />
            <span>Доход за день</span>
          </div>
          <strong className="provider-balance">
            {(() => {
              const usd = data.dailyReportRevenue?.totalRevenueUsd ?? 0
              return `$${usd.toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}`
            })()}
          </strong>
        </article>

        <article className="admin-stat-card">
          <div className="admin-stat-label">
            <IconUsers size={16} />
            <span>Всего пользователей</span>
          </div>
          <strong>{formatNumber(data.stats.users)}</strong>
          <small>{data.stats.activeUsers} active</small>
        </article>

        <article className={`admin-stat-card ${data.stats.errorRate > 5 ? 'danger' : ''}`}>
          <div className="admin-stat-label">
            <IconPulse size={16} />
            <span>Доля ошибок</span>
          </div>
          <strong>{data.stats.errorRate.toFixed(1)}%</strong>
          <small>За 7 дней</small>
        </article>
      </section>

      <section className="admin-chart-full">
        <article className="admin-card">
          <div className="admin-card-header">
            <div>
              <h2>Расходы на использование</h2>
              <p>Токенов обработано по дням (бесплатные и платные)</p>
            </div>
            <span className="admin-chip">7 дней</span>
          </div>
          <div className="admin-spend-chart">
            <SpendChart
              tone="admin"
              points={data.usage}
              emptyTitle="Данных об использовании пока нет"
              emptyDescription="Статистика по токенам появится здесь, когда шлюз начнёт записывать трафик."
            />
          </div>
        </article>
      </section>
    </div>
  )
}
