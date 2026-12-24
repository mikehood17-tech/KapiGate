export type LandingCategory = {
  symbol: string
  title: string
  desc: string
}

export type LandingFaqItem = {
  q: string
  a: string
}

export const LANDING_CATALOG: LandingCategory[] = [
  { symbol: 'Aa', title: 'Текст', desc: 'Диалоги, анализ и генерация текста.' },
  { symbol: '⌘', title: 'Код', desc: 'Помощь с программированием.' },
  { symbol: '◈', title: 'Изображения', desc: 'Работа с визуальными данными.' },
  { symbol: '≋', title: 'Аудио', desc: 'Обработка звуковых данных.' },
]

export const LANDING_FAQ: LandingFaqItem[] = [
  {
    q: 'Как получить API-ключ?',
    a: 'Зарегистрируйтесь, откройте раздел «API-ключи» в кабинете и создайте ключ. Он показывается один раз — сохраните его сразу.',
  },
  {
    q: 'Какие модели доступны?',
    a: 'Полный список с ценами и доступностью — в каталоге моделей. Там же можно отфильтровать по провайдеру и скопировать ID модели.',
  },
  {
    q: 'Совместим ли сервис с OpenAI SDK и IDE?',
    a: 'Да. Есть OpenAI-совместимые маршруты Chat Completions и Responses, а также Anthropic Messages. Настройка Cursor, OpenCode, Hermes, Codex и Claude Code описана в документации.',
  },
  {
    q: 'Как пополнить баланс?',
    a: 'В кабинете в разделе «Пополнить» доступны оплата по СБП, картой и криптовалютой. Баланс пополняется предоплаченными токенами и списывается по факту использования.',
  },
  {
    q: 'Чем подписка отличается от оплаты по факту?',
    a: 'Подписка — пул токенов на срок для бесплатных моделей. Платные модели всегда списываются с основного баланса.',
  },
  {
    q: 'Где смотреть доступность моделей?',
    a: 'На странице «Статус» — телеметрия в реальном времени и доступность за 7 дней по каждому провайдеру.',
  },
]

export const CONNECT_STEPS = [
  'git clone https://github.com/mikehood17-tech/KapiGate.git',
  'cd KapiGate && cp .env.example .env',
  'npm ci && npm run dev:full',
]

export const API_SNIPPET = [
  'POST /v1/chat/completions',
  'Authorization: Bearer YOUR_API_KEY',
  'Content-Type: application/json',
]
