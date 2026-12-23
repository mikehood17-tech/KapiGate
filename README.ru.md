# APInexGate

**Самостоятельно развёртываемая витрина AI API с кошельками клиентов, подписками, промокодами и админ-панелью — на базе [APInex](https://apinex.bond).**

APInexGate — официальный MIT-шлюз APInex для операторов, которые хотят предоставлять доступ к AI-моделям под собственным брендом. Проект объединяет многопротокольный прокси, кабинет клиента и учёт использования.

[Локальная настройка](#локальная-настройка) · [Развертывание](./docs/DEPLOYMENT.md) · [Поддержка](./SUPPORT.md) · [Безопасность](./SECURITY.md)

## Возможности

- Совместимость с OpenAI Chat Completions, Anthropic Messages и OpenAI Responses.
- SSE-стриминг, вызов инструментов и типизированные ответы для поддерживаемых моделей.
- Каталог APInex и отдельные розничные цены на ввод и вывод.
- USD-кошелёк, API-ключи, суточные лимиты, RPM-тарифы, подписки и промокоды.
- Кабинет пользователя и админ-панель.

## Требования

- Node.js 22.x версии 22.13.0 или новее.
- npm, Git, интернет и постоянная файловая система для SQLite.
- Учётная запись и ключ APInex с достаточным балансом или квотой.
- Веб-приложение Google OAuth для регистрации и входа клиентов.

## Локальная настройка

```bash
git clone https://github.com/Apinex-AI/APInexGate.git
cd APInexGate
cp .env.example .env
npm ci
npm run dev:full
```

Перед запуском задайте уникальный `ADMIN_PASSWORD`, параметры `SITE_URL`, `CORS_ORIGINS` и Google OAuth. Откройте `http://localhost:5173/admin`.

Подробнее: [ENV-переменные](./.env.example), [руководство по развертыванию](./docs/DEPLOYMENT.md) и [основная документация на английском](./README.md).

## Проверка

```bash
npm run lint
npm run build
npm test
npm run ci
```

## Поддержка и лицензия

- [SUPPORT.md](./SUPPORT.md) — поддержка ПО
- [SECURITY.md](./SECURITY.md) — конфиденциальное сообщение об уязвимостях
- [CONTRIBUTING.md](./CONTRIBUTING.md) — правила разработки
- [MIT License](./LICENSE)
