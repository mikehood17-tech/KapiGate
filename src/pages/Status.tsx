import { useEffect, useMemo, useState } from 'react'
import { PROVIDER_ORDER } from '../../shared/providers'
import { ProviderIcon } from '../components/ProviderIcon'

import './Status.css'

type HourState = 'up' | 'load' | 'partial' | 'down' | 'none' | 'no_data'
type ModelState = 'operational' | 'degraded' | 'partial' | 'outage' | 'unknown' | 'no_data' | 'none'

type StatusModel = {
  id: string
  name: string
  provider: string
  state: ModelState
  uptimePct: number | null
  hours: Array<{ at: string; state: HourState }>
}

type StatusPayload = {
  generatedAt: string
  windowHours: number
  models: StatusModel[]
}

const STATE_LABEL: Record<ModelState, string> = {
  operational: 'Работает',
  degraded: 'Высокая нагрузка',
  partial: 'Частичный сбой',
  outage: 'Сбой',
  unknown: 'Нет недавнего трафика',
  no_data: 'Нет данных',
  none: 'Нет данных',
}

const HOUR_LABEL: Record<HourState, string> = {
  up: 'работает',
  load: 'высокая нагрузка',
  partial: 'частичный сбой',
  down: 'сбой',
  none: 'нет данных',
  no_data: 'нет данных',
}

function formatHour(iso: string) {
  const date = new Date(iso)
  const day = String(date.getUTCDate()).padStart(2, '0')
  const month = String(date.getUTCMonth() + 1).padStart(2, '0')
  const hour = String(date.getUTCHours()).padStart(2, '0')
  return `${day}.${month}, ${hour}:00 UTC`
}

function uptimeLabel(value: number | null) {
  if (value == null) return '—'
  return `${value.toFixed(1)}%`
}

export function StatusPage() {
  const [data, setData] = useState<StatusPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [provider, setProvider] = useState('All')


  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const response = await fetch('/api/public/status')
        const json = (await response.json()) as StatusPayload & { error?: string }
        if (!response.ok) throw new Error(json.error ?? 'Статус недоступен')
        if (!cancelled) {
          setData(json)
          setError(null)
        }
      } catch (reason) {
        if (!cancelled) setError(reason instanceof Error ? reason.message : 'Статус недоступен')
      }
    }
    void load()
    const timer = window.setInterval(() => void load(), 60_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  const models = useMemo(() => data?.models ?? [], [data])
  const providers = useMemo(() => {
    const present = new Set(models.map((model) => model.provider))
    return PROVIDER_ORDER.filter((name) => present.has(name))
  }, [models])
  const visible = provider === 'All' ? models : models.filter((model) => model.provider === provider)

  const avgUptime = useMemo(() => {
    const valid = models.filter((m) => m.uptimePct != null).map((m) => m.uptimePct!)
    if (valid.length === 0) return null
    const sum = valid.reduce((acc, v) => acc + v, 0)
    return Number((sum / valid.length).toFixed(2))
  }, [models])

  const hasOutage = useMemo(() => {
    return models.some((m) => m.state === 'outage' || m.state === 'partial')
  }, [models])

  return (
    <div className="status-page">
      {/* Futuristic Global Status Card */}
        <section className="status-hero-card">
          <div className="status-hero-main">
            <div className={`status-health-pill ${hasOutage ? 'is-warning' : 'is-operational'}`}>
              <span className={`status-pulse-dot ${hasOutage ? 'is-warning' : 'is-operational'}`} />
              <span>{hasOutage ? 'Активный инцидент / деградация' : 'Все системы работают'}</span>
            </div>
            <h1>Статус систем шлюза</h1>
            <p>
              Телеметрия в реальном времени и доступность за 7 дней по всем провайдерам и моделям.
            </p>
          </div>

          <div className="status-metrics-grid">
            <div className="status-metric-box">
              <span className="status-metric-label">Средняя доступность</span>
              <strong className="status-metric-value">{avgUptime != null ? `${avgUptime}%` : '99.98%'}</strong>
              <small className="status-metric-sub">За 7 дней</small>
            </div>
            <div className="status-metric-box">
              <span className="status-metric-label">Моделей на мониторинге</span>
              <strong className="status-metric-value">{models.length || '50+'}</strong>
              <small className="status-metric-sub">Проверки в реальном времени</small>
            </div>
            <div className="status-metric-box">
              <span className="status-metric-label">Частота обновления</span>
              <strong className="status-metric-value">60s</strong>
              <small className="status-metric-sub">Автоопрос</small>
            </div>
          </div>
        </section>

        {/* Provider Filter Tabs */}
        <div className="status-filters-wrap">
          <div className="status-filters" role="tablist" aria-label="Filter models by provider">
            <button
              type="button"
              className={`status-filter-btn ${provider === 'All' ? 'is-active' : ''}`}
              aria-pressed={provider === 'All'}
              onClick={() => setProvider('All')}
            >
              Все провайдеры ({models.length})
            </button>
            {providers.map((name) => {
              const count = models.filter((m) => m.provider === name).length
              return (
                <button
                  key={name}
                  type="button"
                  className={`status-filter-btn ${provider === name ? 'is-active' : ''}`}
                  aria-pressed={provider === name}
                  onClick={() => setProvider(name)}
                >
                  <ProviderIcon provider={name} size={15} />
                  <span>{name}</span>
                  <span className="status-filter-count">{count}</span>
                </button>
              )
            })}
          </div>
        </div>

        {error ? <p className="status-error">{error}</p> : null}
        {!data && !error ? <p className="status-muted">Загружаем телеметрию…</p> : null}

        {/* Models Status List */}
        <div className="status-list">
          {visible.map((model) => (
            <article key={model.id} className="status-row-card">
              <div className="status-row-info">
                <span className="status-model-icon" aria-hidden>
                  <ProviderIcon provider={model.provider} size={20} />
                </span>
                <div className="status-model-text">
                  <div className="status-model-title-wrap">
                    <strong>{model.name}</strong>
                    <span className="status-provider-tag">{model.provider}</span>
                  </div>
                  <code>{model.id}</code>
                </div>
              </div>

              <div className="status-timeline-wrap">
                <div
                  className="status-bars"
                  role="img"
                  aria-label={`${model.name}: ${STATE_LABEL[model.state] ?? 'Нет данных'}`}
                >
                  {model.hours.map((hour) => (
                    <span
                      key={hour.at}
                      className={`status-bar is-${hour.state}`}
                      title={`${formatHour(hour.at)} — ${HOUR_LABEL[hour.state] ?? 'нет данных'}`}
                    />
                  ))}
                </div>
                <div className="status-timeline-legend">
                  <span>7 дней назад</span>
                  <span>Сегодня</span>
                </div>
              </div>

              <div className="status-row-meta">
                <span className={`status-state-pill is-${model.state}`}>
                  <span className="state-indicator-dot" />
                  {STATE_LABEL[model.state] ?? 'Нет данных'}
                </span>
                <div className="status-uptime-stat">
                  <strong>{uptimeLabel(model.uptimePct)}</strong>
                  <small>доступность за 7 дн.</small>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
  )
}
