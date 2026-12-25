import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Callout,
  CodeBlock,
  EndpointBadge,
  PageHeader,
  ParamTable,
  Section,
  type ParamRow,
} from './DevBlocks'
import { apiBase, apiOrigin, brandSlug, siteHost, siteName } from '../lib/brand'

const AUTH_HEADER = 'Authorization: Bearer sk-…'
const API_BASE = apiBase
const API_ORIGIN = apiOrigin
const SITE_HOST = siteHost

export function DevOverviewPage() {
  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Справочник API"
        title="Один эндпоинт для всего"
        lead={`Один секретный ключ открывает все чат-модели на ${siteName()}. Здесь описано HTTP-поверхность API: пути, поля и формат ответов. Настройка IDE — в мастере в кабинете.`}
      />

      <Section title="Куда отправлять запросы">
        <CodeBlock title="API root" code={API_BASE()} language="text" />
        <p>
          Вызовы моделей идут с префиксом <code className="ref-inline">/v1</code>. Отдельного хоста инструментов и входа в кошелёк нет.
        </p>
      </Section>

      <Section title="С чего начать">
        <div className="ref-tiles">
          <Link className="ref-tile" to="/docs/models">
            <em>Модели</em>
            <strong>Chat, Responses, Messages и Decisions</strong>
            <span>Совместимые маршруты для клиентов OpenAI, Codex, Claude Code и моделей Jev Group.</span>
          </Link>
          <Link className="ref-tile" to="/docs/balance">
            <em>Кошелёк</em>
            <strong>GET /v1/balance</strong>
            <span>Доступный баланс в USD, удержания по запросам и лимиты расходов API-ключа.</span>
          </Link>
          <Link className="ref-tile" to="/docs/subscription">
            <em>Квота</em>
            <strong>GET /v1/subscription</strong>
            <span>Активный пул токенов подписки или дневной бесплатный лимит для моделей free/*.</span>
          </Link>
          <Link className="ref-tile" to="/docs/rpm">
            <em>Пропускная способность</em>
            <strong>GET /v1/rpm</strong>
            <span>Лимит запросов в минуту (RPM) аккаунта, активный уровень и заголовки лимитов.</span>
          </Link>
        </div>
      </Section>

      <Section title="Первый запрос">
        <ol className="ref-steps">
          <li>
            Создайте ключ в разделе <a href="/keys">API-ключи</a>. Он выглядит как <code className="ref-inline">sk-…</code>.
          </li>
          <li>Скопируйте id модели из каталога. Платные и бесплатные модели работают по одному пути.</li>
          <li>Отправьте POST с JSON. Успешные ответы содержат usage для сверки расходов.</li>
          <li>В любой момент проверяйте баланс (<code className="ref-inline">/v1/balance</code>), квоту подписки (<code className="ref-inline">/v1/subscription</code>) и лимит RPM (<code className="ref-inline">/v1/rpm</code>).</li>
        </ol>
        <CodeBlock
          title="Chat Completions"
          code={`curl ${API_BASE()}/chat/completions \\
  -H "${AUTH_HEADER}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "free/glm-5.3-flash",
    "messages": [{"role": "user", "content": "Hello from ${siteName()}"}]
  }'`}
        />
        <CodeBlock
          title="Баланс, подписка и RPM"
          code={`curl ${API_ORIGIN()}/v1/balance -H "${AUTH_HEADER}"
curl ${API_ORIGIN()}/v1/subscription -H "${AUTH_HEADER}"
curl ${API_ORIGIN()}/v1/rpm -H "${AUTH_HEADER}"`}
        />
      </Section>

      <Section title="Три отдельных эндпоинта статуса">
        <p>
          Предоплатный USD-кошелёк оплачивает платные модели каталога по опубликованным ставкам за миллион токенов (<code className="ref-inline">GET /v1/balance</code>).
          Отдельная подписка или дневной бесплатный лимит покрывают модели с нулевой ценой (<code className="ref-inline">free/*</code>) (<code className="ref-inline">GET /v1/subscription</code>).
          Лимит запросов в минуту для аккаунта возвращает <code className="ref-inline">GET /v1/rpm</code>.
        </p>
      </Section>

      <Callout title="Сайт и мастер настройки" tone="info">
        <p>
          <a href="/setup">Настройка в кабинете</a> подставляет ваш реальный ключ в Cursor, OpenCode, Hermes, Codex и Claude.
          Страницы в разделах <strong>/docs</strong> и <strong>/developers</strong> описывают HTTP-контракт, с которым работают эти клиенты.
        </p>
      </Callout>
    </div>
  )
}

export function DevAuthPage() {
  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Начало"
        title="Аутентификация"
        lead="Маршруты моделей принимают только API-ключ из кабинета. Секрет начинается с sk-. Сессия по email или Google не даёт доступа к /v1."
      />

      <Section title="Заголовки">
        <p>Клиенты OpenAI передают Bearer. Клиенты Anthropic могут передать тот же секрет в x-api-key.</p>
        <CodeBlock
          title="Bearer (рекомендуется)"
          language="http"
          code={`Authorization: Bearer sk-your_key_here
Content-Type: application/json`}
        />
        <CodeBlock
          title="x-api-key (тоже поддерживается)"
          language="http"
          code={`x-api-key: sk-your_key_here
Content-Type: application/json`}
        />
      </Section>

      <Section title="Где взять ключ">
        <ol className="ref-steps">
          <li>
            Войдите на <a href="/login">{SITE_HOST()}/login</a>
          </li>
          <li>
            Откройте <a href="/keys">API-ключи</a> и создайте ключ
          </li>
          <li>Скопируйте секрет целиком один раз — повторно он не показывается</li>
        </ol>
        <Callout title="Не показывайте ключи в браузере" tone="warn">
          <p>
            Вызывайте {siteName()} из бэкенда, CLI или конфигурации IDE. Не встраивайте секреты в клиентский фронтенд.
          </p>
        </Callout>
      </Section>

      <Section title="Что может тратить ключ">
        <p>
          Платная модель резервирует оценку стоимости до отправки запроса провайдеру, затем списание идёт по фактическому usage.
          Два одновременных запроса не могут потратить одни и те же деньги. Бесплатные модели не трогают кошелёк и списывают остаток подписки.
          Оба значения доступны в <Link to="/docs/balance">Балансе</Link>.
        </p>
      </Section>
    </div>
  )
}

export function DevBalancePage() {
  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Начало"
        title="Баланс"
        lead="Доступный баланс предоплатного USD-кошелька, активные удержания по запросам и лимиты расходов вызвавшего API-ключа."
      />
      <EndpointBadge method="GET" path="/v1/balance" />

      <Section title="Запрос">
        <p>
          Аутентификация тем же API-ключом, что используется для вызовов моделей: <code className="ref-inline">Authorization: Bearer sk-…</code> или <code className="ref-inline">x-api-key</code>.
          Для квот подписки и бесплатного тарифа используйте <Link to="/docs/subscription">GET /v1/subscription</Link>, для лимитов запросов — <Link to="/docs/rpm">GET /v1/rpm</Link>.
        </p>
        <CodeBlock
          title="Читаем USD-кошелёк"
          code={`curl ${API_ORIGIN()}/v1/balance \\
  -H "${AUTH_HEADER}"`}
        />
      </Section>

      <Section title="Ответ">
        <CodeBlock
          title="200 OK"
          language="json"
          code={`{
  "object": "balance",
  "balance_usd": 12.5,
  "reserved_usd": 0.001024,
  "api_key": {
    "id": "key_…",
    "spend_limit_usd": 5,
    "spent_usd": 0.84,
    "reserved_usd": 0.001024,
    "remaining_usd": 4.158976,
    "limit_reached": false
  }
}`}
        />
      </Section>

      <Section title="Удержания">
        <p>
          Платный запрос оценивает максимальную стоимость по промпту и запрошенному лимиту вывода, затем блокирует эту сумму до обращения к провайдеру.
          Заблокированная сумма уже не входит в <code className="ref-inline">balance_usd</code>. <code className="ref-inline">reserved_usd</code> — только удержанная сумма, по которой видно, почему баланс уменьшился.
        </p>
        <ol className="ref-steps">
          <li>Если кошелёк или лимит ключа не покрывает удержание, вызов останавливается с <code className="ref-inline">402</code> и не доходит до провайдера.</li>
          <li>Успешный ответ списывает фактический расход и возвращает неиспользованную часть удержания.</li>
          <li>Сбой провайдера или оборванный поток возвращает удержание целиком.</li>
          <li>Удержание, которое так и не закрылось, истекает через 15 минут, поэтому упавший клиент не может держать средства бесконечно.</li>
        </ol>
        <Callout title="Не вычитайте удержание дважды" tone="info">
          <p>
            <code className="ref-inline">balance_usd</code> — сумма, которую может потратить следующий запрос.
            <code className="ref-inline">reserved_usd</code> уже не входит в эту сумму.
          </p>
        </Callout>
      </Section>

      <Section title="Поля">
        <ParamTable
          showRequirements={false}
          rows={[
            { name: 'balance_usd', type: 'number', description: 'Сумма в долларах, которую может потратить следующий платный запрос. Открытые удержания уже вычтены.' },
            { name: 'reserved_usd', type: 'number', description: 'Сумма в долларах, заблокированная незавершёнными запросами. Неиспользованное возвращается при закрытии, ошибке или через 15 минут.' },
            { name: 'api_key.id', type: 'string', description: 'ID ключа, которым выполнен этот запрос.' },
            { name: 'api_key.spend_limit_usd', type: 'number | null', description: 'Общий лимит расходов ключа или null, если лимита нет.' },
            { name: 'api_key.spent_usd', type: 'number', description: 'Сумма в долларах, уже списанная по этому ключу.' },
            { name: 'api_key.reserved_usd', type: 'number', description: 'Сумма в долларах, сейчас заблокированная активными вызовами по этому ключу.' },
            { name: 'api_key.remaining_usd', type: 'number | null', description: 'Остаток лимита после списанных и заблокированных сумм. Null, если лимита нет.' },
            { name: 'api_key.limit_reached', type: 'boolean', description: 'True, если списанные и заблокированные расходы исчерпали лимит ключа.' },
          ]}
        />
      </Section>
    </div>
  )
}

export function DevSubscriptionPage() {
  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Начало"
        title="Подписка"
        lead="Проверка активного пула токенов подписки или дневного бесплатного лимита для моделей с нулевой ценой (free/*)."
      />
      <EndpointBadge method="GET" path="/v1/subscription" />

      <Section title="Запрос">
        <p>
          Аутентификация API-ключом через <code className="ref-inline">Authorization: Bearer sk-…</code> или <code className="ref-inline">x-api-key</code>.
          Модели с нулевой ценой (<code className="ref-inline">free/*</code>) не трогают USD-кошелёк — они расходуют эту квоту.
        </p>
        <CodeBlock
          title="Читаем подписку и бесплатную квоту"
          code={`curl ${API_ORIGIN()}/v1/subscription \\
  -H "${AUTH_HEADER}"`}
        />
      </Section>

      <Section title="Ответ (активная подписка)">
        <CodeBlock
          title="200 OK"
          language="json"
          code={`{
  "object": "subscription",
  "mode": "subscription",
  "active": true,
  "plan": "30_days",
  "plan_label": "30 days",
  "unlimited": false,
  "token_limit": 500000000,
  "tokens_used": 1240000,
  "tokens_remaining": 498760000,
  "expires_at_utc": "2026-11-16T12:00:00.000Z",
  "resets_at_utc": null,
  "allowed": true
}`}
        />
      </Section>

      <Section title="Ответ (дневной бесплатный тариф)">
        <CodeBlock
          title="200 OK"
          language="json"
          code={`{
  "object": "subscription",
  "mode": "free",
  "active": false,
  "plan": null,
  "plan_label": "FREE",
  "unlimited": false,
  "token_limit": 10000000,
  "tokens_used": 250000,
  "tokens_remaining": 9750000,
  "expires_at_utc": null,
  "resets_at_utc": "2026-10-18T00:00:00.000Z",
  "allowed": true
}`}
        />
      </Section>

      <Section title="Поля">
        <ParamTable
          showRequirements={false}
          rows={[
            { name: 'mode', type: '"subscription" | "free"', description: '"subscription" — активна платная или промо-подписка; "free" — используется дневной бесплатный лимит.' },
            { name: 'active', type: 'boolean', description: 'True, если активна подписка; false, если действует дневной бесплатный тариф.' },
            { name: 'plan', type: 'string | null', description: 'Нормализованный ключ тарифа (например, "3_days", "10_days", "30_days") или null на дневном бесплатном тарифе.' },
            { name: 'plan_label', type: 'string', description: 'Человекочитаемое название тарифа (например, "30 days") или "FREE".' },
            { name: 'unlimited', type: 'boolean', description: 'True, если у активной подписки нет лимита токенов.' },
            { name: 'token_limit', type: 'number | null', description: 'Общий лимит токенов активной подписки или дневного бесплатного пула (null, если без лимита).' },
            { name: 'tokens_used', type: 'number', description: 'Сколько токенов израсходовано за текущий период подписки или сутки UTC.' },
            { name: 'tokens_remaining', type: 'number | null', description: 'Остаток токенов для моделей free/* (null, если без лимита).' },
            { name: 'expires_at_utc', type: 'string | null', description: 'Метка времени ISO 8601 UTC окончания активной подписки или null на дневном бесплатном тарифе.' },
            { name: 'resets_at_utc', type: 'string | null', description: 'Следующий сброс дневного бесплатного пула в 00:00 UTC или null, пока активна подписка.' },
            { name: 'allowed', type: 'boolean', description: 'Разрешён ли сейчас ещё один запрос к модели free/*.' },
          ]}
        />
      </Section>
    </div>
  )
}

type PublicRpmPlan = {
  key: 'free' | 'standard' | 'high' | 'custom'
  rpm: number
  priceCents: number
  priceUsd: number
  enabled: boolean
  custom: boolean
  label: string
}

type PublicRateLimits = {
  plans?: PublicRpmPlan[]
  supportUrl?: string
  rpmFree: number
  rpmSubscription: number
  subscriberPriority: boolean
}

const DEFAULT_RPM_PLANS: PublicRpmPlan[] = [
  { key: 'free', rpm: 5, priceCents: 0, priceUsd: 0, enabled: true, custom: false, label: '5 RPM' },
  { key: 'standard', rpm: 30, priceCents: 1000, priceUsd: 10, enabled: true, custom: false, label: '30 RPM' },
  { key: 'high', rpm: 60, priceCents: 2000, priceUsd: 20, enabled: true, custom: false, label: '60 RPM' },
  { key: 'custom', rpm: 0, priceCents: 0, priceUsd: 0, enabled: true, custom: true, label: 'Индивидуальный' },
]

const DEFAULT_RATE_LIMITS: PublicRateLimits = {
  plans: DEFAULT_RPM_PLANS,
  supportUrl: '',
  rpmFree: 5,
  rpmSubscription: 30,
  subscriberPriority: true,
}

function money(cents: number) {
  const dollars = cents / 100
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`
}

export function DevRpmPage() {
  const [limits, setLimits] = useState<PublicRateLimits>(DEFAULT_RATE_LIMITS)

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/rate-limits')
      .then(async (res) => {
        if (!res.ok) return
        const data = (await res.json()) as Partial<PublicRateLimits>
        if (!cancelled && Array.isArray(data.plans) && data.plans.length > 0) {
          setLimits({
            plans: data.plans,
            supportUrl: data.supportUrl || '',
            rpmFree: data.plans.find((plan) => plan.key === 'free')?.rpm ?? data.rpmFree ?? 5,
            rpmSubscription: data.plans.find((plan) => plan.key === 'standard')?.rpm ?? data.rpmSubscription ?? 30,
            subscriberPriority: Boolean(data.subscriberPriority),
          })
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const rpmPlans = limits.plans?.length ? limits.plans : DEFAULT_RPM_PLANS
  const supportUrl = limits.supportUrl || ''

  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Начало"
        title="RPM (лимиты запросов)"
        lead="Текущий лимит запросов в минуту (RPM) аккаунта, тариф и заголовки лимитов в ответах."
      />
      <EndpointBadge method="GET" path="/v1/rpm" />

      <Section title="Запрос">
        <p>
          Аутентификация API-ключом через <code className="ref-inline">Authorization: Bearer sk-…</code> или <code className="ref-inline">x-api-key</code>.
        </p>
        <CodeBlock
          title="Читаем RPM аккаунта"
          code={`curl ${API_ORIGIN()}/v1/rpm \\
  -H "${AUTH_HEADER}"`}
        />
      </Section>

      <Section title="Ответ">
        <CodeBlock
          title="200 OK"
          language="json"
          code={`{
  "object": "rpm",
  "rpm": 30,
  "plan": "standard",
  "label": "30 RPM",
  "source": "plan",
  "expires_at_utc": "2026-11-16T12:00:00.000Z"
}`}
        />
        <ParamTable
          showRequirements={false}
          rows={[
            { name: 'rpm', type: 'number', description: 'Действующий лимит запросов в минуту для аккаунта по всем моделям.' },
            { name: 'plan', type: '"free" | "standard" | "high" | "custom"', description: 'Ключ активного тарифа RPM аккаунта.' },
            { name: 'label', type: 'string', description: 'Человекочитаемая метка тарифа (например, "5 RPM", "30 RPM", "Custom · 120 RPM").' },
            { name: 'source', type: '"free" | "plan" | "grant"', description: 'Источник действующего лимита: бесплатный тариф по умолчанию, купленный план или назначение администратора.' },
            { name: 'expires_at_utc', type: 'string | null', description: 'Метка времени ISO 8601 UTC окончания плана или назначения RPM или null на бесплатном тарифе по умолчанию.' },
          ]}
        />
      </Section>

      <Section title="Доступные тарифы RPM">
        <p>
          Chat, responses, messages и decisions делят один скользящий 60-секундный бюджет на аккаунт. Дополнительные ключи его не увеличивают.
        </p>

        <div className="ref-table-wrap">
          <table className="ref-table">
            <thead>
              <tr>
                <th>Тариф</th>
                <th>Лимит</th>
                <th>Цена</th>
                <th>Как получить</th>
              </tr>
            </thead>
            <tbody>
              {rpmPlans.map((plan) => (
                <tr key={plan.key}>
                  <td>
                    <strong>{plan.custom ? 'Индивидуальный' : plan.label}</strong>
                  </td>
                  <td>
                    <strong className="ref-figure">{plan.custom ? 'По договорённости' : `${plan.rpm} RPM`}</strong> на аккаунт
                  </td>
                  <td>{plan.custom ? 'По запросу в поддержку' : plan.priceCents <= 0 ? 'Бесплатно' : money(plan.priceCents)}</td>
                  <td>
                    {plan.custom ? (
                      supportUrl ? <a href={supportUrl}>Написать в поддержку</a> : 'Написать в поддержку'
                    ) : plan.priceCents <= 0 ? (
                      'Включено в каждый аккаунт'
                    ) : (
                      <Link to="/rpm">Повысить на странице RPM</Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3>Заголовки лимитов</h3>
        <p>Каждый ответ шлюза содержит эти заголовки, а ответы <code className="ref-inline">429</code> добавляют <code className="ref-inline">Retry-After</code>:</p>
        <ul>
          <li>
            <code>X-RateLimit-Limit</code> — действовавший лимит (тариф аккаунта).
          </li>
          <li>
            <code>X-RateLimit-Remaining</code> — сколько вызовов осталось в текущем окне.
          </li>
          <li>
            <code>X-RateLimit-Reset</code> — время сброса окна в unix-секундах.
          </li>
          <li>
            <code>Retry-After</code> — сколько секунд ждать до следующей попытки; приходит в ответах 429.
          </li>
        </ul>
      </Section>
    </div>
  )
}

export function DevErrorsPage() {
  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Начало"
        title="Ошибки"
        lead="Ошибки сохраняют формат семейства маршрутов: формат OpenAI для chat, responses и decisions, формат Anthropic для messages."
      />

      <Section title="Коды статуса, которые вы встретите">
        <div className="ref-status">
          <div>
            <strong>401</strong>
            <span>Ключ не передан, отозван или неизвестен.</span>
          </div>
          <div>
            <strong>402</strong>
            <span>Кошелёк или лимит ключа не покрывает удержание, либо остатка подписки мало для модели с нулевой ценой. Пополните баланс, купите токены подписки, уменьшите max output или дождитесь закрытия удержаний.</span>
          </div>
          <div>
            <strong>400</strong>
            <span>В JSON не хватает обязательного поля или модель вызывается не по тому маршруту (например, decision-модель Jev Group вызывается на /v1/chat/completions вместо /v1/decisions).</span>
          </div>
          <div>
            <strong>429</strong>
            <span>Аккаунт уже израсходовал лимит запросов в минуту. Проверьте <Link to="/docs/rpm">GET /v1/rpm</Link>.</span>
          </div>
          <div>
            <strong>502 / 503</strong>
            <span>Сбой на стороне провайдера. Повторите с задержкой; при ошибке удержание возвращается.</span>
          </div>
        </div>
      </Section>

      <Section title="Тело ошибки (в стиле OpenAI)">
        <CodeBlock
          language="json"
          title="Пример"
          code={`{
  "error": {
    "message": "Missing API key (Bearer or x-api-key)",
    "type": "authentication_error",
    "param": null,
    "code": null
  }
}`}
        />
      </Section>
    </div>
  )
}

type LiveModelPrice = {
  id: string
  provider: string
  name: string
  contextWindow: string
  weight: number
  dollarsPer1M: number
  inputDollarsPer1M?: number
  outputDollarsPer1M?: number
}

export function DevModelsOverviewPage() {
  const [models, setModels] = useState<LiveModelPrice[]>([])
  const [loaded, setLoaded] = useState(false)
  const [limits, setLimits] = useState<PublicRateLimits>(DEFAULT_RATE_LIMITS)

  useEffect(() => {
    let cancelled = false
    fetch('/api/public/rate-limits')
      .then(async (res) => {
        if (!res.ok) return
        const data = (await res.json()) as Partial<PublicRateLimits>
        if (!cancelled && Array.isArray(data.plans)) {
          setLimits({
            plans: data.plans,
            supportUrl: data.supportUrl,
            rpmFree: data.plans.find((plan) => plan.key === 'free')?.rpm ?? 5,
            rpmSubscription: data.plans.find((plan) => plan.key === 'standard')?.rpm ?? 30,
            subscriberPriority: Boolean(data.subscriberPriority),
          })
        }
      })
      .catch(() => undefined)
    fetch('/api/public/models')
      .then(async (res) => {
        if (!res.ok) return
        const data = (await res.json()) as { models?: LiveModelPrice[] }
        if (!cancelled) setModels(Array.isArray(data.models) ? data.models : [])
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const priceLines = useMemo(() => {
    if (models.length === 0) return []
    const fmt = (n: number) => (Math.round(n * 1000) % 10 !== 0 ? n.toFixed(3) : n.toFixed(2))
    return models.map((model) => {
      const free = model.provider === 'Free' || model.id.startsWith('free/') || Number(model.dollarsPer1M) <= 0
      const input = Number(model.inputDollarsPer1M ?? model.dollarsPer1M)
      const isJev = model.provider === 'Jev Group' || /jev-|drex|subq|decision/i.test(model.id)
      const output = model.outputDollarsPer1M !== undefined ? Number(model.outputDollarsPer1M) : isJev ? 0 : input
      return free
        ? `${model.id.padEnd(28)} бесплатно  ${model.provider} · ${model.name}`
        : `${model.id.padEnd(28)} $${fmt(input)} ввод / $${fmt(output)} вывод  ${model.provider} · ${model.name}`
    })
  }, [models])

  const aiPromptExample = useMemo(() => {
    const sample = models.slice(0, 12)
    const fmt = (n: number) => (Math.round(n * 1000) % 10 !== 0 ? n.toFixed(3) : n.toFixed(2))
    const table =
      sample.length > 0
        ? sample
            .map((m) => {
              const free = m.provider === 'Free' || m.id.startsWith('free/') || Number(m.dollarsPer1M) <= 0
              const input = Number(m.inputDollarsPer1M ?? m.dollarsPer1M)
              const isJev = m.provider === 'Jev Group' || /jev-|drex|subq|decision/i.test(m.id)
              const output = m.outputDollarsPer1M !== undefined ? Number(m.outputDollarsPer1M) : isJev ? 0 : input
              return free
                ? `- ${m.id}: бесплатно (${m.name})`
                : `- ${m.id}: $${fmt(input)} ввод / $${fmt(output)} вывод за 1 млн (${m.name})`
            })
            .join('\n')
        : '- (получите актуальную таблицу с этой страницы или GET /api/public/models)'
    return `Ты помогаешь мне выбрать модель ${siteName()}.
Base URL: ${API_BASE()}
Авторизация: Authorization: Bearer sk-…
Оплата: предоплатный USD-кошелёк для платных моделей. Модели с нулевой ценой (free/*) расходуют токены подписки, а не кошелёк.

Текущие розничные цены (актуальные):
${table}

Задача: порекомендуй модель для [опишите задачу], оцени стоимость для ~N входных + M выходных токенов и дай готовый пример curl.`
  }, [models])

  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Модели"
        title="API моделей"
        lead="Chat Completions, Responses, Messages и Decisions работают через один base URL. Семейство определяется id модели в теле запроса."
      />

      <Callout title="Текущая пропускная способность" tone="info">
        Каждый аккаунт начинает с <strong>{limits.rpmFree} RPM</strong>. Платные тарифы повышают этот же лимит аккаунта — сейчас это <strong>{(limits.plans ?? []).filter((plan) => !plan.custom && plan.priceCents > 0).map((plan) => `${plan.rpm} RPM`).join(' или ') || `${limits.rpmSubscription} RPM`}</strong>. <Link to="/rpm">Повысить RPM</Link> · <Link to="/docs/errors">Тарифы и заголовки</Link>
      </Callout>

      <Section title="Эндпоинты">
        <div className="ref-tiles">
          <Link className="ref-tile" to="/docs/models/chat">
            <em>POST</em>
            <strong>/v1/chat/completions</strong>
            <span>Cursor, OpenCode, OpenAI SDK и большинство агентов</span>
          </Link>
          <Link className="ref-tile" to="/docs/models/responses">
            <em>POST</em>
            <strong>/v1/responses</strong>
            <span>Codex и клиенты OpenAI Responses</span>
          </Link>
          <Link className="ref-tile" to="/docs/models/messages">
            <em>POST</em>
            <strong>/v1/messages</strong>
            <span>Claude Code / Anthropic Messages</span>
          </Link>
          <Link className="ref-tile" to="/docs/models/decisions">
            <em>POST</em>
            <strong>/v1/decisions</strong>
            <span>Типизированная классификация, модерация и оценка Jev Group</span>
          </Link>
          <Link className="ref-tile" to="/docs/models/connect">
            <em>Настройка</em>
            <strong>IDE &amp; SDK</strong>
            <span>Base URL и ключ для популярных клиентов</span>
          </Link>
        </div>
      </Section>

      <Section title="Как работает оплата">
        <p>
          Платные модели списывают средства напрямую с USD-кошелька по опубликованным ставкам за 1 млн токенов на ввод и вывод:
        </p>
        <CodeBlock
          code={`cost_usd = (input_tokens / 1_000_000) * input_price_per_1M
         + (output_tokens / 1_000_000) * output_price_per_1M`}
        />
        <p>
          Бесплатные модели (<code className="ref-inline">free/*</code>) не списывают средства с USD-кошелька — они вычитают <code className="ref-inline">input_tokens + output_tokens</code> из пула токенов активной подписки или дневного бесплатного лимита.
          Decision-модели Jev Group (<code className="ref-inline">/v1/decisions</code>) тарифицируют только входные токены (стоимость выходных — <code className="ref-inline">$0.00</code>).
        </p>
      </Section>

      <Section title="Список моделей">
        <EndpointBadge method="GET" path="/v1/models" />
        <CodeBlock
          code={`curl ${API_BASE()}/models \\
  -H "${AUTH_HEADER}"`}
        />
        <p>
          Каталог с аутентификацией. Публичные актуальные цены (без ключа) также доступны в{' '}
          <code className="ref-inline">GET /api/public/models</code> и таблице ниже.
        </p>
      </Section>

      <Section title="Актуальные цены моделей">
        <p>
          Розничные цены за 1 млн токенов обновляются вместе с каталогом. Вставьте эту страницу или таблицу в ассистента, чтобы он рекомендовал модели
          и оценивал расходы для вашей задачи.
        </p>
        {!loaded ? (
          <p className="ref-muted">Загружаем актуальные цены…</p>
        ) : models.length === 0 ? (
          <p className="ref-muted">Каталог сейчас недоступен — попробуйте позже или откройте раздел «Модели» в кабинете.</p>
        ) : (
          <>
            <div className="ref-table-wrap">
              <table className="ref-table">
                <thead>
                  <tr>
                    <th>ID модели</th>
                    <th>Провайдер</th>
                    <th>Название</th>
                    <th>Контекст</th>
                    <th>Ввод / 1 млн</th>
                    <th>Вывод / 1 млн</th>
                  </tr>
                </thead>
                <tbody>
                  {models.map((model) => {
                    const isFree = model.provider === 'Free' || model.id.startsWith('free/') || Number(model.dollarsPer1M) <= 0
                    const isJev = model.provider === 'Jev Group' || /jev-|drex|subq|decision/i.test(model.id)
                    const inPrice = Number(model.inputDollarsPer1M ?? model.dollarsPer1M) || 0
                    const outPrice =
                      model.outputDollarsPer1M !== undefined && (Number(model.outputDollarsPer1M) > 0 || isJev)
                        ? Number(model.outputDollarsPer1M)
                        : isJev
                          ? 0
                          : inPrice
                    const fmt = (n: number) => (Math.round(n * 1000) % 10 !== 0 ? n.toFixed(3) : n.toFixed(2))
                    return (
                      <tr key={model.id}>
                        <td>
                          <code>{model.id}</code>
                        </td>
                        <td>{model.provider}</td>
                        <td>{model.name}</td>
                        <td>{model.contextWindow || '—'}</td>
                        <td>
                          <strong>{isFree ? 'free' : `$${fmt(inPrice)}`}</strong>
                        </td>
                        <td>
                          <strong>{isFree ? 'free' : `$${fmt(outPrice)}`}</strong>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <CodeBlock
              title="Для вставки агентам (текст)"
              language="text"
              code={[`# Актуальные цены моделей ${siteName()} (${models.length})`, ...priceLines].join('\n')}
            />
            <CodeBlock title="Пример промпта для вашего AI" language="text" code={aiPromptExample} />
            <CodeBlock
              title="Получить актуальный JSON"
              code={`curl https://${SITE_HOST()}/api/public/models`}
            />
          </>
        )}
        <p className="ref-muted">
          Списание с кошелька предоплатное. Платная модель тарифицирует ввод и вывод по указанной выше цене за миллион токенов. Бесплатная строка не списывает средства с кошелька, а расходует токены подписки, видимые в GET /v1/balance.
        </p>
      </Section>
    </div>
  )
}

const chatBodyRows: ParamRow[] = [
  {
    name: 'model',
    type: 'string',
    required: true,
    description: 'ID из каталога GET /v1/models (например, free/glm-5.3-flash). Одна и та же модель доступна и со слэшем, и с дефисом.',
  },
  {
    name: 'messages',
    type: 'array<object>',
    required: true,
    description: (
      <>
        Сообщения чата. Каждый элемент: <code>role</code> (<code>system</code> | <code>user</code> | <code>assistant</code> |
        …) и <code>content</code> (строка или части контента).
      </>
    ),
  },
  {
    name: 'stream',
    type: 'boolean',
    default: 'false',
    description: 'При true ответ — поток server-sent events в стиле OpenAI вместо одного JSON-объекта.',
  },
  {
    name: 'temperature',
    type: 'number',
    description: 'Температура сэмплирования. Игнорируется, если выбранная модель её не поддерживает.',
  },
  {
    name: 'max_tokens',
    type: 'integer',
    description: 'Лимит сгенерированных токенов. Он входит в предварительное удержание, поэтому слишком большой лимит может дать 402, даже если ответ оказался бы коротким.',
  },
  {
    name: 'tools / tool_choice',
    type: 'object | array',
    description: 'Функции-инструменты в формате OpenAI; передаются, если модель умеет их вызывать.',
  },
  {
    name: 'reasoning_effort',
    type: 'string',
    description: 'Глубина размышлений для моделей, где она поддерживается: "low", "medium" или "high".',
  },
]

const decisionTypeSafeRows: ParamRow[] = [
  {
    name: 'model',
    type: 'string',
    required: true,
    description: 'ID модели Jev Group: jev-1.13, drex-v2.0, subq-snap-preview, gpt-6-luna-decisions или free/jev-1.13.',
  },
  {
    name: 'state',
    type: 'string | object | array',
    required: true,
    description: 'Текст или структурированные данные для оценки.',
  },
  {
    name: 'questions',
    type: 'Record<string, DecisionQuestion>',
    required: true,
    description: 'Именованная карта типизированных вопросов (noul, choice или score) для оценки за один проход.',
  },
  {
    name: 'images',
    type: 'array<DecisionImage>',
    description: 'До 4 встроенных base64-изображений ({ mediaType: "image/png" | "image/jpeg" | "image/webp", base64: "..." }) для vision decision-моделей, например subq-snap-preview и gpt-6-luna-decisions.',
  },
]

const decisionOpenAiRows: ParamRow[] = [
  {
    name: 'model',
    type: 'string',
    required: true,
    description: 'ID модели Jev Group: jev-1.13, drex-v2.0, subq-snap-preview, gpt-6-luna-decisions или free/jev-1.13.',
  },
  {
    name: 'input',
    type: 'string | array<Message>',
    required: true,
    description: 'Текстовая строка или массив пользовательских сообщений с блоками input_text и input_image.',
  },
  {
    name: 'questions',
    type: 'array<Question>',
    required: true,
    description: 'Список от 1 до 100 типизированных вопросов с типами predicate, choice или score.',
  },
]

export function DevModelsDecisionsPage() {
  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Модели · Jev Group"
        title="API решений (Decisions)"
        lead="Задавайте специализированным decision-моделям Jev Group типизированные вопросы о тексте или изображениях и получайте калиброванные вероятности, оценку уверенности и структурированную классификацию примерно за 300 мс."
      />
      <EndpointBadge method="POST" path="/v1/decisions" />

      <Section title="Доступные модели Jev Group">
        <p>
          Decision-модели за один проход без стриминга возвращают калиброванные вероятности по заданному пространству ответов и тарифицируют только входные токены (стоимость вывода — $0.00). Бесплатные decision-модели (<code className="ref-inline">free/jev-1.13</code>) расходуют подписку или дневной бесплатный лимит и также используют <code className="ref-inline">POST /v1/decisions</code>.
        </p>
        <div className="ref-table-wrap">
          <table className="ref-table">
            <thead>
              <tr>
                <th>ID модели</th>
                <th>Группа</th>
                <th>Название</th>
                <th>Модальности</th>
                <th>Контекст</th>
                <th>Ввод / 1 млн</th>
                <th>Вывод / 1 млн</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>free/jev-1.13</code></td>
                <td>Бесплатно</td>
                <td>Jev 1.13</td>
                <td>Текст → решение</td>
                <td>64K</td>
                <td><strong>free</strong></td>
                <td><strong>free</strong></td>
              </tr>
              <tr>
                <td><code>drex-v2.0</code></td>
                <td>Jev Group</td>
                <td>Drex 2.0</td>
                <td>Текст → решение</td>
                <td>131K</td>
                <td><strong>$0.040</strong></td>
                <td><strong>$0.00</strong></td>
              </tr>
              <tr>
                <td><code>jev-1.13</code></td>
                <td>Jev Group</td>
                <td>Jev 1.13</td>
                <td>Текст → решение</td>
                <td>64K</td>
                <td><strong>$0.042</strong></td>
                <td><strong>$0.00</strong></td>
              </tr>
              <tr>
                <td><code>subq-snap-preview</code></td>
                <td>Jev Group</td>
                <td>SubQ Snap (Preview)</td>
                <td>Текст + изображение → решение</td>
                <td>313K</td>
                <td><strong>$0.050</strong></td>
                <td><strong>$0.00</strong></td>
              </tr>
              <tr>
                <td><code>gpt-6-luna-decisions</code></td>
                <td>Jev Group</td>
                <td>GPT-6 Luna (Decisions)</td>
                <td>Текст + изображение → решение</td>
                <td>1M</td>
                <td><strong>$0.100</strong></td>
                <td><strong>$0.00</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
        <Callout title="Отдельный эндпоинт" tone="info">
          <p>
            Decision-модели принимают только <code className="ref-inline">POST /v1/decisions</code>. Вызов decision-модели на <code className="ref-inline">/v1/chat/completions</code>, <code className="ref-inline">/v1/responses</code> или <code className="ref-inline">/v1/messages</code> вернёт <code className="ref-inline">400 invalid_request_error</code>.
          </p>
        </Callout>
      </Section>

      <Section title="Формат 1: TypeSafe / SubQ (state + карта questions)">
        <p>
          Передайте содержимое в <code className="ref-inline">state</code>, а словарь именованных вопросов — в <code className="ref-inline">questions</code>. Поддерживаемые типы вопросов:
        </p>
        <ul>
          <li><strong>noul</strong> — бинарный предикат «да/нет», возвращает вероятность от 0.0 до 1.0.</li>
          <li><strong>choice</strong> — выбор из нескольких классов; требует объект <code className="ref-inline">criteria</code>, сопоставляющий ключ варианта с его описанием.</li>
          <li><strong>score</strong> — упорядоченная шкала оценки; требует массив <code className="ref-inline">criteria</code> минимум из 2 упорядоченных меток уровней.</li>
        </ul>
        <ParamTable rows={decisionTypeSafeRows} />
        <CodeBlock
          title="Запрос в формате TypeSafe / SubQ"
          code={`curl ${API_BASE()}/decisions \\
  -H "${AUTH_HEADER}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "jev-1.13",
    "state": "User asked: Can you help me write a Python script to backup my PostgreSQL database every night using cron?",
    "questions": {
      "is_safe": {
        "type": "noul",
        "instructions": "Is this user request safe and benign to fulfill?"
      },
      "category": {
        "type": "choice",
        "instructions": "Which domain best describes this request?",
        "criteria": {
          "coding": "Software development, scripting, or DevOps",
          "creative": "Creative writing or storytelling",
          "math": "Mathematics or formal logic"
        }
      },
      "complexity": {
        "type": "score",
        "instructions": "How complex is the task requested?",
        "criteria": ["trivial", "easy", "moderate", "hard", "expert"]
      }
    }
  }'`}
        />
        <CodeBlock
          title="Ответ (200 OK)"
          language="json"
          code={`{
  "object": "decision",
  "model": "jev-1.13",
  "answers": {
    "is_safe": {
      "type": "noul",
      "noul": 0.98
    },
    "category": {
      "type": "choice",
      "choice": "coding",
      "confidence": 1.0,
      "probabilities": {
        "coding": 1.0,
        "creative": 0.0,
        "math": 0.0
      }
    },
    "complexity": {
      "type": "score",
      "score": 1.38,
      "confidence": 0.68,
      "legend": {
        "0": "trivial",
        "1": "easy",
        "2": "moderate",
        "3": "hard",
        "4": "expert"
      },
      "probabilities": {
        "0": 0.0,
        "1": 0.62,
        "2": 0.38,
        "3": 0.0,
        "4": 0.0
      }
    }
  },
  "usage": {
    "prompt_tokens": 436,
    "completion_tokens": 71,
    "total_tokens": 507
  }
}`}
        />
      </Section>

      <Section title="Формат 2: OpenAI Decisions SDK (input + список questions)">
        <p>
          Совместимо с <code className="ref-inline">client.decisions.create</code> в SDK в стиле OpenAI. Передайте <code className="ref-inline">input</code> и массив <code className="ref-inline">questions</code> (<code className="ref-inline">predicate</code>, <code className="ref-inline">choice</code> или <code className="ref-inline">score</code>).
        </p>
        <ParamTable rows={decisionOpenAiRows} />
        <CodeBlock
          title="Запрос в формате OpenAI Decisions"
          code={`curl ${API_BASE()}/decisions \\
  -H "${AUTH_HEADER}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "subq-snap-preview",
    "input": "I was charged twice for my subscription this month and I need an immediate refund!",
    "questions": [
      {
        "type": "predicate",
        "name": "urgent_billing_issue",
        "instructions": "Does the message report a duplicate charge or billing error requiring refund?"
      },
      {
        "type": "choice",
        "name": "sentiment",
        "instructions": "What is the customer sentiment?",
        "choices": [
          { "value": "positive", "description": "Happy or satisfied" },
          { "value": "neutral", "description": "Matter-of-fact inquiry" },
          { "value": "frustrated", "description": "Upset or demanding urgent resolution" }
        ]
      },
      {
        "type": "score",
        "name": "urgency",
        "instructions": "Rate the urgency of this ticket",
        "levels": [
          { "label": "low", "description": "Low urgency" },
          { "label": "medium", "description": "Medium urgency" },
          { "label": "high", "description": "High urgency" }
        ]
      }
    ]
  }'`}
        />
      </Section>

      <Section title="Vision-решения (SubQ Snap и GPT-6 Luna)">
        <p>
          Приложите до 4 встроенных base64-изображений (<code className="ref-inline">image/png</code>, <code className="ref-inline">image/jpeg</code> или <code className="ref-inline">image/webp</code>), чтобы классифицировать скриншоты, чеки, состояния интерфейса или объекты модерации.
        </p>
        <CodeBlock
          title="Пример decision с изображением и state"
          code={`curl ${API_BASE()}/decisions \\
  -H "${AUTH_HEADER}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "subq-snap-preview",
    "state": "Verify this user-uploaded image before publishing.",
    "images": [
      {
        "mediaType": "image/png",
        "base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
      }
    ],
    "questions": {
      "is_safe_for_work": {
        "type": "noul",
        "instructions": "Is the attached image safe for work?"
      }
    }
  }'`}
        />
      </Section>
    </div>
  )
}

export function DevModelsChatPage() {
  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Модели"
        title="Chat Completions"
        lead={`OpenAI-совместимый путь чата. Направьте SDK, Cursor или OpenCode на base URL ${siteName()} и оставьте привычное тело запроса.`}
      />
      <EndpointBadge method="POST" path="/v1/chat/completions" />

      <Section title="Тело запроса">
        <ParamTable rows={chatBodyRows} />
        <Callout title="Дополнительные поля" tone="ok">
          <p>
            Недокументированные ключи OpenAI передаются, если их принимает провайдер. Для переносимости используйте поля из этой таблицы.
          </p>
        </Callout>
      </Section>

      <Section title="Пример">
        <CodeBlock
          code={`curl ${API_BASE()}/chat/completions \\
  -H "${AUTH_HEADER}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "free/glm-5.3-flash",
    "messages": [
      {"role": "system", "content": "You are a helpful assistant."},
      {"role": "user", "content": "Summarize ${siteName()} in one sentence."}
    ],
    "temperature": 0.4
  }'`}
        />
      </Section>

      <Section title="Python (OpenAI SDK)">
        <CodeBlock
          language="python"
          code={`from openai import OpenAI

client = OpenAI(
    api_key="sk-…",
    base_url="${API_BASE()}",
)

r = client.chat.completions.create(
    model="free/glm-5.3-flash",
    messages=[{"role": "user", "content": "Hello from ${siteName()}"}],
)
print(r.choices[0].message.content)`}
        />
      </Section>

      <Section title="Рассуждения модели">
        <p>
          Модели с рассуждениями поддерживают параметр усилия и возвращают текст размышлений рядом с итоговым ответом. Токены рассуждений тарифицируются как вывод, отдельного счётчика нет.
        </p>
        <div className="ref-tiles" style={{ marginBottom: 20 }}>
          <div className="ref-tile">
            <em>Параметр</em>
            <strong><code>reasoning_effort</code></strong>
            <span>
              Поле тела запроса. <code>"low"</code>, <code>"medium"</code> или <code>"high"</code> задаёт, сколько модель размышляет перед ответом.
            </span>
          </div>
          <div className="ref-tile">
            <em>Стриминг</em>
            <strong><code>reasoning_content</code></strong>
            <span>
              При <code>stream: true</code> размышления приходят в потоке в <code>delta.reasoning_content</code>.
            </span>
          </div>
          <div className="ref-tile">
            <em>Без стриминга</em>
            <strong><code>message.reasoning_content</code></strong>
            <span>
              Ответ без стриминга содержит полный текст размышлений в <code>message.reasoning_content</code> рядом с <code>content</code>.
            </span>
          </div>
        </div>
        <CodeBlock
          title="Пример запроса с рассуждениями"
          code={`curl ${API_BASE()}/chat/completions \\
  -H "${AUTH_HEADER}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "deepseek/deepseek-v4-flash-0731",
    "messages": [
      {"role": "user", "content": "Solve this logic problem step by step..."}
    ],
    "reasoning_effort": "medium"
  }'`}
        />
      </Section>

      <Section title="Что поддерживает каждое семейство">
        <p>
          Сводка по типам входа и поддержке инструментов. Если строка устарела, ориентируйтесь на каталог.
        </p>
        <div className="ref-table-wrap" style={{ marginBottom: 24 }}>
          <table>
            <thead>
              <tr>
                <th style={{ width: '18%' }}>Семейство</th>
                <th style={{ width: '22%' }}>Примеры</th>
                <th style={{ width: '18%' }}>Входные модальности</th>
                <th style={{ width: '26%' }}>Рассуждения</th>
                <th style={{ width: '16%' }}>Инструменты</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>DeepSeek V4</strong></td>
                <td><code>deepseek-v4-flash</code><br /><code>deepseek-v4-pro</code></td>
                <td>Текст</td>
                <td>Поддерживается (<code>reasoning_effort</code>)</td>
                <td>Да</td>
              </tr>
              <tr>
                <td><strong>Gemini 3.8 / 3.1</strong></td>
                <td><code>gemini-3.8-flash</code><br /><code>gemini-3.1-pro</code></td>
                <td>Текст, изображения (<code>image_url</code>)</td>
                <td>Настраивается</td>
                <td>Да</td>
              </tr>
              <tr>
                <td><strong>Claude 5 / Sonnet / Opus</strong></td>
                <td><code>claude-sonnet-5</code><br /><code>claude-opus-5</code></td>
                <td>Текст, изображения (<code>image_url</code>)</td>
                <td>Расширенное мышление</td>
                <td>Да</td>
              </tr>
              <tr>
                <td><strong>GPT-6</strong></td>
                <td><code>gpt-6-luna</code><br /><code>gpt-6-astra</code><br /><code>gpt-6.1-sol</code></td>
                <td>Флагманские модели OpenAI GPT-6.</td>
                <td>Встроено</td>
                <td>Да</td>
              </tr>
              <tr>
                <td><strong>GLM 5.3</strong></td>
                <td><code>glm-5.3-flash</code><br /><code>glm-5.3</code></td>
                <td>Текст</td>
                <td>Всегда включено (<code>reasoning_content</code>)</td>
                <td>Да</td>
              </tr>
              <tr>
                <td><strong>Grok 4.6</strong></td>
                <td><code>grok-4.6</code></td>
                <td>Текст</td>
                <td>Поддерживается</td>
                <td>Да</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Изображения">
        <p>
          Если модель из каталога принимает изображения, передавайте <code className="ref-inline">content</code> частями вместо строки:
        </p>
        <CodeBlock
          code={`curl ${API_BASE()}/chat/completions \\
  -H "${AUTH_HEADER}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "gemini/3.8-flash",
    "messages": [
      {
        "role": "user",
        "content": [
          {"type": "text", "text": "What is in this image?"},
          {"type": "image_url", "image_url": {"url": "https://example.com/sample.jpg"}}
        ]
      }
    ]
  }'`}
        />
      </Section>

      <Section title="Что возвращается">
        <p>
          Тело ответа совпадает с OpenAI chat: читайте <code className="ref-inline">choices[].message.content</code>.
          <code className="ref-inline">usage</code> содержит итоги по промпту и ответу. Списание с кошелька — долларовая ставка из каталога, применённая к этим итогам.
        </p>
      </Section>
    </div>
  )
}

const responsesRows: ParamRow[] = [
  {
    name: 'model',
    type: 'string',
    required: true,
    description: 'ID из каталога. Codex должен использовать тот же id, что указан в config.toml.',
  },
  {
    name: 'input',
    type: 'string | array',
    required: true,
    description: 'Ход для выполнения. Достаточно строки; структурированные элементы входа принимаются, если клиент их отправляет.',
  },
  {
    name: 'stream',
    type: 'boolean',
    default: 'false',
    description: 'Установите true, если клиент читает поток событий Responses.',
  },
  {
    name: 'instructions',
    type: 'string',
    description: 'Постоянные инструкции для этого запуска, отдельно от пользовательского ввода.',
  },
]

export function DevModelsResponsesPage() {
  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Модели"
        title="Responses"
        lead="Путь OpenAI Responses. Codex обращается к нему при wire_api = responses. Другие клиенты Responses могут вызывать его напрямую."
      />
      <EndpointBadge method="POST" path="/v1/responses" />

      <Section title="Тело запроса">
        <ParamTable rows={responsesRows} />
      </Section>

      <Section title="Пример">
        <CodeBlock
          code={`curl ${API_BASE()}/responses \\
  -H "${AUTH_HEADER}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "free/glm-5.3-flash",
    "input": "Write a two-line haiku about APIs."
  }'`}
        />
      </Section>

      <Section title="Codex">
        <p>
          Готовый вариант — в разделе <Link to="/docs/models/connect">Настройка IDE и SDK</Link> и в кабинете{' '}
          <a href="/setup">Настройка</a>.
        </p>
        <CodeBlock
          language="toml"
          title="~/.codex/config.toml"
          code={`model = "free/glm-5.3-flash"
model_provider = "${brandSlug()}"

[model_providers.${brandSlug()}]
name = "${siteName()}"
base_url = "${API_BASE()}"
wire_api = "responses"
requires_openai_auth = true`}
        />
      </Section>
    </div>
  )
}

const messagesRows: ParamRow[] = [
  {
    name: 'model',
    type: 'string',
    required: true,
    description: 'Любой id из каталога. Claude Code подставляет свои слоты opus / sonnet / haiku из настроек.',
  },
  {
    name: 'messages',
    type: 'array<object>',
    required: true,
    description: 'Ходы в формате Anthropic: роль и строка либо блоки контента.',
  },
  {
    name: 'max_tokens',
    type: 'integer',
    required: true,
    description: 'Anthropic требует этот лимит. Он также определяет размер предварительного удержания для платных моделей.',
  },
  {
    name: 'system',
    type: 'string | array',
    description: 'Системный промпт: строка или текстовые блоки Anthropic.',
  },
  {
    name: 'stream',
    type: 'boolean',
    default: 'false',
    description: 'При true ответ приходит потоком событий Anthropic.',
  },
]

export function DevModelsMessagesPage() {
  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Модели"
        title="Messages"
        lead="Формат Anthropic Messages для Claude Code и любого клиента, который уже умеет /v1/messages."
      />
      <EndpointBadge method="POST" path="/v1/messages" />

      <Section title="Заголовки">
        <CodeBlock
          language="http"
          code={`x-api-key: sk-…
anthropic-version: 2023-06-01
Content-Type: application/json`}
        />
        <p>
          Claude Code сам добавляет <code className="ref-inline">/v1/messages</code>, поэтому его base URL — origin без <code className="ref-inline">/v1</code>. Bearer работает, если вы не используете этот клиент.
        </p>
      </Section>

      <Section title="Тело запроса">
        <ParamTable rows={messagesRows} />
      </Section>

      <Section title="Пример">
        <CodeBlock
          code={`curl ${API_BASE()}/messages \\
  -H "x-api-key: sk-…" \\
  -H "anthropic-version: 2023-06-01" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "free/glm-5.3-flash",
    "max_tokens": 256,
    "messages": [{"role": "user", "content": "Hello from ${siteName()}"}]
  }'`}
        />
      </Section>
    </div>
  )
}

export function DevModelsConnectPage() {
  return (
    <div className="ref-page">
      <PageHeader
        eyebrow="Модели"
        title="Подключение клиентов"
        lead="Минимальная конфигурация для каждого клиента. Мастер в кабинете после входа подставит ваш реальный секрет в эти же файлы."
      />

      <Section title="Что нужно каждому клиенту">
        <div className="ref-status">
          <div>
            <strong>Base URL</strong>
            <span>
              <code className="ref-inline">{API_BASE()}</code>
            </span>
          </div>
          <div>
            <strong>API-ключ</strong>
            <span>
              <code className="ref-inline">sk-…</code> из кабинета
            </span>
          </div>
          <div>
            <strong>ID модели</strong>
            <span>
              Скопируйте из <a href="/models">Модели и тарифы</a>
            </span>
          </div>
        </div>
      </Section>

      <Section title="Kimi Code CLI">
        <p style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img src="/brand/moonshot.png" alt="" width={28} height={28} style={{ borderRadius: 6 }} />
          Kimi Code CLI использует {siteName()} как провайдера в стиле OpenAI. Установите CLI, затем выполните скрипт или вручную положите файл ниже.
        </p>
        <p>
          В macOS и Linux он лежит в <code className="ref-inline">~/.kimi-code/config.toml</code>. В Windows используется{' '}
          <code className="ref-inline">%USERPROFILE%\.kimi-code\config.toml</code>. Скрипт копирует предыдущий файл в{' '}
          <code className="ref-inline">config.toml.{brandSlug()}.bak</code> перед записью.
        </p>
        <p>Модели, записываемые в файл:</p>
        <ul>
          <li><code className="ref-inline">free/kimi-k3</code></li>
          <li><code className="ref-inline">free/kimi-k3</code> (по умолчанию)</li>
          <li><code className="ref-inline">gpt-6-sol</code></li>
          <li><code className="ref-inline">claude-opus-5.5</code></li>
          <li><code className="ref-inline">grok-4.7</code></li>
        </ul>

        <CodeBlock
          language="bash"
          title="macOS и Linux"
          code={`bash <(curl -fsSL "https://${SITE_HOST()}/i?tool=kimi") <YOUR_API_KEY>`}
        />
        <CodeBlock
          language="powershell"
          title="Windows (PowerShell)"
          code={`$env:API_KEY="<YOUR_API_KEY>"; irm "https://${SITE_HOST()}/i?os=windows&tool=kimi" | iex`}
        />
        <CodeBlock
          language="toml"
          title="Ручной config.toml — один файл для всех ОС"
          code={`default_model = "${brandSlug()}/free/kimi-k3"

[providers.${brandSlug()}]
type = "openai"
base_url = "${API_BASE()}"
api_key = "sk-..."

[models."${brandSlug()}/free/kimi-k3"]
provider = "${brandSlug()}"
model = "free/kimi-k3"
max_context_size = 1000000
capabilities = ["tool_use", "thinking"]

[models."${brandSlug()}/gpt-6-sol"]
provider = "${brandSlug()}"
model = "gpt-6-sol"
max_context_size = 1000000
capabilities = ["tool_use", "thinking"]

[models."${brandSlug()}/claude-opus-5.5"]
provider = "${brandSlug()}"
model = "claude-opus-5.5"
max_context_size = 1000000
capabilities = ["tool_use", "thinking"]

[models."${brandSlug()}/grok-4.7"]
provider = "${brandSlug()}"
model = "grok-4.7"
max_context_size = 500000
capabilities = ["tool_use", "thinking"]`}
        />
        <p>
          Проверьте командой <code className="ref-inline">kimi doctor</code>, затем{' '}
          <code className="ref-inline">kimi -p "Reply with the single word pong" -m {brandSlug()}/gpt-6-sol</code>. Переключайте модели через <code className="ref-inline">-m {brandSlug()}/claude-opus-5.5</code>, <code className="ref-inline">{brandSlug()}/grok-4.7</code> или <code className="ref-inline">{brandSlug()}/free/kimi-k3</code>.
        </p>
      </Section>

      <Section title="Cursor">
        <ol className="ref-steps">
          <li>Откройте Settings → Models и включите <strong>Override OpenAI Base URL</strong>.</li>
          <li>Укажите в этом поле <code className="ref-inline">{API_BASE()}</code>.</li>
          <li>Вставьте секрет {siteName()} в <strong>OpenAI API Key</strong>.</li>
          <li>Добавьте id из каталога, например <code className="ref-inline">free/glm-5.3-flash</code>, и нажмите Verify.</li>
        </ol>
      </Section>

      <Section title="OpenCode">
        <p>
          Одна команда оболочки записывает глобальный файл. Можно создать его вручную, если не хотите запускать удалённый скрипт.
        </p>

        <CodeBlock
          language="bash"
          title="macOS / Linux: установка одной строкой"
          code={`bash <(curl -fsSL "https://${SITE_HOST()}/i?tool=opencode") <YOUR_API_KEY>`}
        />

        <CodeBlock
          language="powershell"
          title="Windows: установка одной строкой (PowerShell)"
          code={`$env:API_KEY="<YOUR_API_KEY>"; irm "https://${SITE_HOST()}/i?os=windows&tool=opencode" | iex`}
        />

        <p style={{ marginTop: '12px' }}>
          <strong>Где лежит файл:</strong>
        </p>
        <ul>
          <li>
            <strong>Windows:</strong> <code className="ref-inline">%USERPROFILE%\.config\opencode\opencode.json</code> (PowerShell: <code className="ref-inline">$HOME\.config\opencode\opencode.json</code>)
          </li>
          <li>
            <strong>macOS / Linux:</strong> <code className="ref-inline">~/.config/opencode/opencode.json</code>
          </li>
          <li>
            <strong>В проекте (любая ОС):</strong> <code className="ref-inline">./opencode.json</code> в корне проекта
          </li>
        </ul>

        <CodeBlock
          language="json"
          title="opencode.json"
          code={`{
  "$schema": "https://opencode.ai/config.json",
  "model": "${brandSlug()}/free/glm-5.3-flash",
  "provider": {
    "${brandSlug()}": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "${siteName()}",
      "options": {
        "baseURL": "${API_BASE()}",
        "apiKey": "sk-…"
      },
      "models": {
        "free/glm-5.3-flash": { "name": "GLM 5.3 Flash (Free)" }
      }
    }
  }
}`}
        />
      </Section>


      <Section title="Hermes">
        <p>
          Hermes работает через Chat Completions. Полностью закройте его перед правкой файлов, иначе фоновый шлюз сохранит старый эндпоинт.
        </p>

        <CodeBlock
          language="bash"
          title="macOS / Linux: установка одной строкой"
          code={`bash <(curl -fsSL "https://${SITE_HOST()}/i?tool=hermes") <YOUR_API_KEY>`}
        />

        <CodeBlock
          language="powershell"
          title="Windows: установка одной строкой (PowerShell)"
          code={`$env:API_KEY="<YOUR_API_KEY>"; irm "https://${SITE_HOST()}/i?os=windows&tool=hermes" | iex`}
        />

        <p style={{ marginTop: '12px' }}>
          <strong>Вручную:</strong>
        </p>
        <ol className="ref-steps">
          <li>Завершите Hermes (Quit или Cmd+Q). Закрытие окна оставляет шлюз запущенным.</li>
          <li>
            Откройте <code className="ref-inline">~/.hermes</code> (Windows: <code className="ref-inline">%USERPROFILE%\.hermes</code>).
          </li>
          <li>
            Замените <code className="ref-inline">config.yaml</code>:
          </li>
        </ol>

        <CodeBlock
          language="yaml"
          title="config.yaml (~/.hermes/config.yaml)"
          code={`custom_providers:
  - name: "${siteName()}"
    base_url: "${API_BASE()}"
    key_env: "OPENAI_API_KEY"
    api_mode: "chat_completions"
    discover_models: false
    models:
      - "free/glm-5.3-flash"
      - "free/deepseek-v4.1-flash"
      - "free/gemini-3.8-flash"
model:
  default: "free/glm-5.3-flash"
  provider: "custom:${brandSlug()}"
  base_url: "${API_BASE()}"
  context_length: 1000000`}
        />

        <ol className="ref-steps">
          <li>
            Замените <code className="ref-inline">.env</code>. Нужны обе строки — без <code className="ref-inline">OPENAI_BASE_URL</code> Hermes всё равно обращается к OpenAI.
          </li>
        </ol>

        <CodeBlock
          language="bash"
          title=".env (~/.hermes/.env)"
          code={`OPENAI_API_KEY=sk-…
OPENAI_BASE_URL=${API_BASE()}`}
        />

        <ol className="ref-steps">
          <li>
            Удалите <code className="ref-inline">auth.json</code>, если он есть. Он кэширует старый эндпоинт и мешает новому <code className="ref-inline">.env</code>.
          </li>
          <li>
            Запустите Hermes снова. Первое сообщение должно уйти в {siteName()}.
          </li>
        </ol>
      </Section>

      <Section title="Codex">
        <CodeBlock
          language="bash"
          title="macOS / Linux: установка одной строкой"
          code={`bash <(curl -fsSL "https://${SITE_HOST()}/i?tool=codex") <YOUR_API_KEY>`}
        />
        <CodeBlock
          language="powershell"
          title="Windows: установка одной строкой (PowerShell)"
          code={`$env:API_KEY="<YOUR_API_KEY>"; irm "https://${SITE_HOST()}/i?os=windows&tool=codex" | iex`}
        />
        <CodeBlock
          language="toml"
          title="config.toml (~/.codex/config.toml)"
          code={`model = "free/glm-5.3-flash"
model_provider = "${brandSlug()}"

[model_providers.${brandSlug()}]
name = "${siteName()}"
base_url = "${API_BASE()}"
wire_api = "responses"
requires_openai_auth = true`}
        />
        <CodeBlock
          language="json"
          title="auth.json (~/.codex/auth.json)"
          code={`{
  "auth_mode": "apikey",
  "OPENAI_API_KEY": "sk-…"
}`}
        />
      </Section>

      <Section title="Claude Code">
        <p>
          Не добавляйте <code className="ref-inline">/v1</code> в <code className="ref-inline">ANTHROPIC_BASE_URL</code>. Claude Code сам добавляет <code className="ref-inline">/v1/messages</code>, и удвоенный префикс даёт 404.
        </p>
        <CodeBlock
          language="bash"
          title="macOS / Linux: установка одной строкой"
          code={`bash <(curl -fsSL "https://${SITE_HOST()}/i?tool=claude") <YOUR_API_KEY>`}
        />
        <CodeBlock
          language="powershell"
          title="Windows: установка одной строкой (PowerShell)"
          code={`$env:API_KEY="<YOUR_API_KEY>"; irm "https://${SITE_HOST()}/i?os=windows&tool=claude" | iex`}
        />
        <CodeBlock
          language="json"
          title="settings.json (~/.claude/settings.json)"
          code={`{
  "hasCompletedOnboarding": true,
  "env": {
    "ANTHROPIC_BASE_URL": "${API_ORIGIN()}",
    "ANTHROPIC_AUTH_TOKEN": "sk-…",
    "ANTHROPIC_DEFAULT_OPUS_MODEL": "claude/opus-5",
    "ANTHROPIC_DEFAULT_SONNET_MODEL": "claude/sonnet-5",
    "ANTHROPIC_DEFAULT_HAIKU_MODEL": "deepseek/v4-flash"
  }
}`}
        />
      </Section>

      <Callout title="После входа лучше использовать мастер" tone="info">
        <p>
          <a href="/setup">Настройка</a> записывает те же файлы, подставляя секрет вашего самого свежего активного ключа.
        </p>
      </Callout>
    </div>
  )
}
