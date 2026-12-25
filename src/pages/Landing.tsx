import { useEffect, useMemo, useRef, useState } from 'react'
import { PROVIDER_ORDER } from '../../shared/providers'
import { officialPriceForModel } from '../../shared/officialPrices'

import { ProviderIcon } from '../components/ProviderIcon'
import { userApi } from '../auth/userApi'
import { captureReferralFromUrl } from '../auth/referral'
import { useSiteLinks } from '../lib/siteLinks'
import { apiOrigin } from '../lib/brand'
import { BrandName } from '../components/BrandName'
import { API_SNIPPET, CONNECT_STEPS, LANDING_CATALOG, LANDING_FAQ } from './landingContent'
import './Landing.css'

type PublicModel = {
  id: string
  provider: string
  name: string
  contextWindow: string
  weight: number
  dollarsPer1M: number
  inputDollarsPer1M?: number
  outputDollarsPer1M?: number
}

type PublicPlan = {
  key: string
  label: string
  days: number
  kind: 'custom' | 'unlimited'
  tokenLimit: number | null
  priceUsd: number
  isFeatured?: boolean
}

const LANDING_PROVIDERS = PROVIDER_ORDER.filter((name) => name !== 'Free')

const FALLBACK_PAID_MODELS: PublicModel[] = [
  { id: 'claude-opus-5.5', provider: 'Claude', name: 'Claude Opus', contextWindow: '200K', weight: 1, dollarsPer1M: 0.25 },
  { id: 'claude-3-7-sonnet', provider: 'Claude', name: 'Claude 3.7 Sonnet', contextWindow: '200K', weight: 1, dollarsPer1M: 0.25 },
  { id: 'gpt-6-sol', provider: 'GPT', name: 'GPT-6 Sol', contextWindow: '128K', weight: 1, dollarsPer1M: 0.25 },
  { id: 'gpt-6-astra', provider: 'GPT', name: 'GPT-6 Astra', contextWindow: '128K', weight: 1, dollarsPer1M: 0.25 },
  { id: 'deepseek-v4-pro', provider: 'DeepSeek', name: 'DeepSeek V4 Pro', contextWindow: '64K', weight: 1, dollarsPer1M: 0.25 },
  { id: 'kimi-k3', provider: 'Kimi', name: 'Kimi K3', contextWindow: '200K', weight: 1, dollarsPer1M: 0.25 },
  { id: 'gemini-3.1-pro', provider: 'Gemini', name: 'Gemini 3.1 Pro', contextWindow: '1M', weight: 1, dollarsPer1M: 0.25 },
  { id: 'grok-4.7', provider: 'Grok', name: 'Grok 4.7', contextWindow: '128K', weight: 1, dollarsPer1M: 0.25 },
]

function formatSpend(usd: number) {
  if (!Number.isFinite(usd)) return '—'
  if (usd >= 100) return `$${Math.round(usd).toLocaleString('en-US')}`
  if (usd >= 1) return `$${usd.toFixed(2)}`
  return `$${usd.toFixed(3)}`
}

function cheaperTimes(official: number, ours: number) {
  if (!(official > 0) || !(ours > 0) || official <= ours) return null
  const times = official / ours
  return times >= 10 ? Math.round(times) : Math.round(times * 10) / 10
}

function modelRate(model: PublicModel) {
  const input = Number(model.inputDollarsPer1M ?? model.dollarsPer1M) || 0
  const output = Number(model.outputDollarsPer1M ?? model.dollarsPer1M) || input
  return { input, output }
}

function officialRate(model: PublicModel) {
  const own = modelRate(model)
  const official = officialPriceForModel(model.id)
  if (official && official.inputPer1M > 0) {
    return { input: official.inputPer1M, output: official.outputPer1M > 0 ? official.outputPer1M : official.inputPer1M }
  }
  return { input: own.input * 3, output: own.output * 3 }
}

function ControlPanel({ models, online }: { models: PublicModel[]; online: boolean }) {
  const [modelOpen, setModelOpen] = useState(false)
  const [modelSearch, setModelSearch] = useState('')
  const modelPickRef = useRef<HTMLDivElement>(null)
  const [modelId, setModelId] = useState('claude-opus-5.5')
  const [millions, setMillions] = useState(10)

  const options = useMemo(
    () =>
      models.filter(
        (model) =>
          model.provider !== 'Free' &&
          !model.id.startsWith('free/') &&
          Number(model.dollarsPer1M) > 0,
      ),
    [models],
  )
  const list = options.length > 0 ? options : FALLBACK_PAID_MODELS
  const filteredOptions = useMemo(() => {
    const q = modelSearch.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q),
    )
  }, [list, modelSearch])

  const selected = list.find((model) => model.id === modelId) ?? list[0]

  useEffect(() => {
    if (!modelOpen) return
    function handleOutside(event: MouseEvent) {
      if (modelPickRef.current && !modelPickRef.current.contains(event.target as Node)) {
        setModelOpen(false)
        setModelSearch('')
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [modelOpen])

  const own = modelRate(selected)
  const official = officialRate(selected)
  const oursTotal = (own.input + own.output) * millions / 2
  const officialTotal = (official.input + official.output) * millions / 2
  const savingsMult = cheaperTimes(officialTotal, oursTotal)
  const savingsPercent = officialTotal > 0 ? Math.max(0, Math.round((1 - oursTotal / officialTotal) * 100)) : 0

  return (
    <article className="plate kg-console">
      <div className="panel-head">
        <div>
          <div className="eyebrow">Панель управления</div>
          <h2>AI Models</h2>
        </div>
        <span className={`kg-badge ${online ? 'is-online' : 'is-warn'}`}>
          <span className="led" />
          {online ? 'Online' : 'Нестабильно'}
        </span>
      </div>

      <div className="deck-controls">
        <div className="deck-field">
          <label className="deck-label">Модель</label>
          <div className="model-picker" ref={modelPickRef}>
            <button type="button" className="model-btn" onClick={() => setModelOpen((o) => !o)}>
              <span className="model-btn-lead">
                <ProviderIcon provider={selected.provider} modelId={selected.id} size={18} />
                <span className="model-btn-name">{selected.name}</span>
              </span>
              <span className="model-btn-meta">
                <span className="model-price-badge">${own.input.toFixed(2)} / ${own.output.toFixed(2)}</span>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className={`model-chevron ${modelOpen ? 'is-open' : ''}`}>
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </span>
            </button>
            {modelOpen && (
              <div className="model-dropdown">
                <div className="model-dd-head">
                  <span>Доступные модели</span>
                  <span className="model-count">Моделей: {filteredOptions.length}</span>
                </div>
                <input
                  type="text"
                  className="model-search"
                  placeholder="Поиск модели или провайдера…"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                />
                <div className="model-list">
                  {filteredOptions.map((m) => {
                    const rate = modelRate(m)
                    return (
                      <button
                        key={m.id}
                        type="button"
                        className={`model-item ${selected.id === m.id ? 'is-active' : ''}`}
                        onClick={() => {
                          setModelId(m.id)
                          setModelOpen(false)
                          setModelSearch('')
                        }}
                      >
                        <span className="model-item-lead">
                          <ProviderIcon provider={m.provider} modelId={m.id} size={16} />
                          <span className="model-item-text">
                            <span className="model-item-title">{m.name}</span>
                            <code className="model-code">{m.id}</code>
                          </span>
                        </span>
                        <span className="model-cost">${rate.input.toFixed(2)} / ${rate.output.toFixed(2)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="deck-field">
          <div className="deck-vol-label">
            <span>Объём</span>
            <strong>{millions} млн токенов</strong>
          </div>
          <input
            type="range"
            min={1}
            max={100}
            step={1}
            value={millions}
            className="deck-slider"
            style={{
              background: `linear-gradient(to right, #1f1f1f 0%, #1f1f1f ${millions}%, #e2e4e8 ${millions}%, #e2e4e8 100%)`,
            }}
            onChange={(e) => setMillions(Number(e.target.value))}
          />
          <div className="deck-pills">
            {[5, 10, 25, 50, 100].map((v) => (
              <button
                key={v}
                type="button"
                className={`deck-pill ${millions === v ? 'is-active' : ''}`}
                onClick={() => setMillions(v)}
              >
                {v} млн
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="duel">
        <div className="duel-card">
          <div className="duel-head">
            <span className="duel-tag">Напрямую у вендора</span>
            <small>Официальный прайс</small>
          </div>
          <div className="duel-split">
            <div className="duel-box">
              <span>Ввод</span>
              <strong>{formatSpend(official.input * millions)}</strong>
            </div>
            <div className="duel-divider" />
            <div className="duel-box">
              <span>Вывод</span>
              <strong>{formatSpend(official.output * millions)}</strong>
            </div>
          </div>
        </div>
        <div className="duel-card is-ours">
          <div className="duel-head">
            <span className="duel-tag is-ours">KAPI key</span>
            {savingsMult ? <span className="savings-badge">{savingsMult}× дешевле</span> : null}
          </div>
          <div className="duel-amount">
            <strong>{formatSpend(oursTotal)}</strong>
            {savingsPercent > 0 ? <small className="percent-badge">-{savingsPercent}%</small> : null}
          </div>
        </div>
      </div>

      <div className="providers-bar">
        <span className="providers-title">Провайдеры:</span>
        <div className="providers-list">
          {LANDING_PROVIDERS.map((name) => (
            <span key={name} className="provider-chip">
              <ProviderIcon provider={name} size={14} />
              <span>{name}</span>
            </span>
          ))}
        </div>
      </div>
    </article>
  )
}

function CompareChart({ models }: { models: PublicModel[] }) {
  const options = models.length > 0 ? models : FALLBACK_PAID_MODELS
  const [modelId, setModelId] = useState(options[0]?.id ?? 'claude-opus-5.5')
  const [volume, setVolume] = useState(25)
  const selected = options.find((m) => m.id === modelId) ?? options[0]
  const volumes = [1, 5, 10, 25, 50, 100]

  const own = modelRate(selected)
  const official = officialRate(selected)
  const oursValues = volumes.map((v) => ((own.input + own.output) * v) / 2)
  const officialValues = volumes.map((v) => ((official.input + official.output) * v) / 2)
  const max = Math.max(...officialValues, ...oursValues, 0.0001)
  const toPoints = (values: number[]) =>
    values
      .map((val, index) => `${(index / (values.length - 1)) * 700},${170 - (val / max) * 140}`)
      .join(' ')
  const currentIndex = volumes.reduce((best, v, i) => (Math.abs(v - volume) < Math.abs(volumes[best] - volume) ? i : best), 0)
  const currentOurs = oursValues[currentIndex]
  const currentOfficial = officialValues[currentIndex]

  return (
    <article className="plate kg-compare">
      <div className="eyebrow">03 / Сравнение</div>
      <h2>Сравните стоимость моделей</h2>
      <div className="compare-controls">
        <label>
          Модель
          <select value={selected.id} onChange={(e) => setModelId(e.target.value)}>
            {options.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Объём, млн токенов: {volume}
          <input type="range" min={1} max={100} value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
        </label>
      </div>
      <div className="chart">
        <div className="chart-grid" aria-hidden />
        <svg viewBox="0 0 700 180" preserveAspectRatio="none" role="img" aria-label="График стоимости: KAPI key и официальный прайс">
          <polyline points={toPoints(officialValues)} fill="none" stroke="#9ca3af" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          <polyline points={toPoints(oursValues)} fill="none" stroke="#1f1f1f" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <div className="chart-legend">
        <span><i className="is-ours" /> KAPI key</span>
        <span><i /> Официальный прайс</span>
        <span className="chart-note">При {volumes[currentIndex]} млн: {formatSpend(currentOurs)} против {formatSpend(currentOfficial)}</span>
      </div>
    </article>
  )
}

export function Landing() {
  const [loggedIn, setLoggedIn] = useState(false)
  const [models, setModels] = useState<PublicModel[]>([])
  const [plans, setPlans] = useState<PublicPlan[]>([])
  const [online, setOnline] = useState(true)
  const links = useSiteLinks()

  useEffect(() => {
    captureReferralFromUrl()
  }, [])

  useEffect(() => {
    userApi
      .me()
      .then((data) => setLoggedIn(Boolean(data.user)))
      .catch(() => setLoggedIn(false))

    fetch('/api/public/models')
      .then(async (res) => {
        if (!res.ok) return
        const data = (await res.json()) as { models?: PublicModel[] }
        setModels(Array.isArray(data.models) ? data.models : [])
      })
      .catch(() => undefined)

    fetch('/api/public/subscriptions')
      .then(async (res) => {
        if (!res.ok) return
        const data = (await res.json()) as { plans?: PublicPlan[] }
        setPlans(Array.isArray(data.plans) ? data.plans : [])
      })
      .catch(() => undefined)

    fetch('/api/public/status')
      .then(async (res) => {
        if (!res.ok) return
        const data = (await res.json()) as { models?: Array<{ state?: string }> }
        if (Array.isArray(data.models)) {
          setOnline(!data.models.some((m) => m.state === 'outage' || m.state === 'partial'))
        }
      })
      .catch(() => undefined)
  }, [])

  const paidModelsCount = models.filter((m) => m.provider !== 'Free' && !m.id.startsWith('free/')).length || FALLBACK_PAID_MODELS.length
  const tariffPlans = useMemo(() => {
    const visible = plans.filter((plan) => plan.priceUsd > 0)
    return (visible.length > 0 ? visible : plans).slice(0, 4)
  }, [plans])

  return (
    <div className="kg">
      <div className="kg-rail kg-rail-l" aria-hidden />
      <div className="kg-rail kg-rail-r" aria-hidden />

      <div className="kg-topbar">
        <a href="/" className="kg-brand">
          <img src="/brand/mark.png" alt="" />
          <span><BrandName /></span>
        </a>
        <nav className="kg-nav" aria-label="Навигация">
          <a href="#catalog">Каталог</a>
          <a href="#compare">Сравнение</a>
          <a href="#tariffs">Тарифы</a>
          <a href="#api">API</a>
          <a href="#faq">FAQ</a>
        </nav>
        <div className="kg-top-actions">
          <a className="kg-top-link" href="/models">Модели</a>
          <a className="kg-top-link" href="/docs">Документация</a>
          <a className="kg-top-link" href="/status">Статус</a>
          {loggedIn ? (
            <a className="kg-btn kg-btn-dark kg-btn-sm" href="/overview">Открыть кабинет <span>↗</span></a>
          ) : (
            <>
              <a className="kg-top-link" href="/login">Войти</a>
              <a className="kg-btn kg-btn-dark kg-btn-sm" href="/register">Подключить <span>↗</span></a>
            </>
          )}
        </div>
      </div>

      <main className="kg-main">
        <section id="home" className="kg-row kg-hero">
          <article className="plate kg-hero-copy">
            <div className="eyebrow"><span className="led" /> AI GATEWAY / 01</div>
            <h1>Модели ИИ.<br />Каталог и запуск<br />через Web &amp; API</h1>
            <p>
              Единый API-ключ для Claude, GPT, Gemini, DeepSeek и других моделей. Подключайте модели, управляйте лимитами и оплачивайте использование из одного кабинета.
            </p>
            <div className="kg-stats">
              <div><strong>{paidModelsCount}</strong><small>моделей</small></div>
              <div><strong>3</strong><small>протокола</small></div>
              <div><strong>1</strong><small>API-ключ</small></div>
            </div>
            <div className="kg-hero-actions">
              <a className="kg-btn kg-btn-dark" href={loggedIn ? '/overview' : '/register'}>
                {loggedIn ? 'Открыть кабинет' : 'Начать работу'} <span>↗</span>
              </a>
              <a className="kg-btn kg-btn-light" href="/models">Каталог моделей</a>
              <span className="knobs" aria-hidden><i /><i /><i /></span>
            </div>
            <div className="kg-host-line">
              <span className="led" />
              <span>{apiOrigin().replace(/^https?:\/\//, '')} · 99.99%</span>
              {links.telegram ? <a href={links.telegram} target="_blank" rel="noreferrer">Telegram</a> : null}
            </div>
          </article>
          <ControlPanel models={models} online={online} />
        </section>

        <section id="connect" className="kg-row kg-connect">
          <article className="plate kg-section-intro">
            <div className="eyebrow">01 / Подключение</div>
            <h2>Подключение и запуск</h2>
            <p>Разверните шлюз и подключите upstream-ключ. Подробная установка — в документации.</p>
            <div className="kg-inline-links">
              <a href="/docs">Документация ↗</a>
              <a href="/docs/models/connect">Настройка IDE ↗</a>
            </div>
            <span className="knobs" aria-hidden><i /><i /></span>
          </article>
          <article className="plate kg-terminal">
            <div className="terminal-head"><span className="terminal-dots">● ● ●</span><span>TERMINAL</span></div>
            <pre><code><em>$</em> {CONNECT_STEPS[0]}{'\n'}<em>$</em> {CONNECT_STEPS[1]}{'\n'}<em>$</em> {CONNECT_STEPS[2]}</code></pre>
          </article>
        </section>

        <section id="catalog" className="kg-section">
          <div className="plate kg-section-title">
            <div className="eyebrow">02 / Каталог</div>
            <h2>Каталог и типы моделей</h2>
          </div>
          <div className="kg-catalog-grid">
            {LANDING_CATALOG.map((item) => (
              <article key={item.title} className="plate kg-feature">
                <span className="kg-symbol" aria-hidden>{item.symbol}</span>
                <h3>{item.title}</h3>
                <p>{item.desc}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="compare" className="kg-section">
          <CompareChart models={models} />
        </section>

        <section id="tariffs" className="kg-section">
          <div className="plate kg-section-title">
            <div className="eyebrow">04 / Тарифы</div>
            <h2>Тарифы и доступ к моделям</h2>
          </div>
          {tariffPlans.length > 0 ? (
            <div className="kg-tariff-grid">
              {tariffPlans.map((plan) => (
                <article key={plan.key} className={`plate kg-price ${plan.isFeatured ? 'is-featured' : ''}`}>
                  {plan.isFeatured ? <span className="kg-price-tag">ХИТ</span> : null}
                  <h3>{plan.label}</h3>
                  <strong>${Number.isInteger(plan.priceUsd) ? plan.priceUsd : plan.priceUsd.toFixed(2)}</strong>
                  <p>{plan.kind === 'unlimited' ? 'Без лимита токенов' : 'Пул токенов'} · {plan.days} дн.</p>
                  <a href="/pricing">Подробнее ↗</a>
                </article>
              ))}
            </div>
          ) : (
            <p className="kg-note">Тарифы подписок появятся здесь после настройки.</p>
          )}
          <p className="kg-note">Оплата по СБП, картой или криптовалютой. Цены и состав каталога обновляются автоматически.</p>
        </section>

        <section id="api" className="kg-section">
          <div className="plate kg-section-title">
            <div className="eyebrow">05 / Интеграция</div>
            <h2>CLI и API для работы с моделями</h2>
          </div>
          <div className="kg-api-grid">
            <article className="plate kg-api-card">
              <span className="kg-symbol" aria-hidden>›_</span>
              <h3>API и SDK</h3>
              <p>Подключайте инструменты разработки через OpenAI-совместимый протокол.</p>
              <code>/v1/responses</code>
            </article>
            <article className="plate kg-terminal">
              <div className="terminal-head"><span className="terminal-dots">● ● ●</span><span>HTTP REQUEST</span></div>
              <pre><code><em>POST</em> {API_SNIPPET[0].replace(/^POST /, '')}{'\n'}{API_SNIPPET[1]}{'\n'}{API_SNIPPET[2]}</code></pre>
            </article>
          </div>
          <div className="kg-inline-links kg-api-links">
            <a href="/docs">Документация API ↗</a>
            <a href="/docs/models/chat">Chat Completions ↗</a>
            <a href="/docs/models/responses">Responses ↗</a>
          </div>
        </section>

        <section id="faq" className="kg-section">
          <article className="plate kg-faq">
            <div>
              <div className="eyebrow">06 / Поддержка</div>
              <h2>Частые вопросы</h2>
              <span className="knobs" aria-hidden><i /><i /><i /></span>
            </div>
            <div className="kg-faq-list">
              {LANDING_FAQ.map((item) => (
                <details key={item.q}>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </article>
        </section>
      </main>

      <footer className="kg-footer">
        <span><BrandName /> / AI API Gateway</span>
        <div className="kg-footer-links">
          <a href="/models">Модели</a>
          <a href="/pricing">Тарифы</a>
          <a href="/docs">Документация</a>
          <a href="/status">Статус</a>
        </div>
        <a href="#home">Наверх ↑</a>
      </footer>
    </div>
  )
}
