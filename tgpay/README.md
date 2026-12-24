# Unified Payment Gateway (Telegram Stars + СБП + USDT)

Шлюз для цифровых товаров и подписок: Telegram Stars (XTR) внутри Telegram,
СБП/карты/USDT через внешний домен.

## Быстрый запуск (Docker)

1. Скопируйте `.env.example` в `.env` и заполните ключи.
   `GATEWAY_API_KEY` обязателен: без него `/api/v1/*` отвечает `503`.
2. Запустите:
   ```bash
   docker compose up -d --build
   ```
3. Поставьте `nginx.conf` перед `127.0.0.1:8000` (HTTPS обязателен для вебхуков BANKA и RUBREK).
4. Проверьте: `curl https://pay.yourdomain.com/health` → `{"status":"ok"}`.

Вебхуки провайдеров:
- BANKA: `https://pay.yourdomain.com/webhooks/banka`
- RUBREK: `https://pay.yourdomain.com/webhooks/rubrek`

## Пайплайн внедрения в любой проект

1. **Внутренние цифровые товары в Telegram** продавайте через встроенный бот
   (Telegram Stars `XTR`, `provider_token=""`).
2. **СБП, карты и USDT** создавайте через `POST /api/v1/payments` с заголовком
   `Authorization: Bearer <GATEWAY_API_KEY>`:
   ```bash
   curl -X POST https://pay.yourdomain.com/api/v1/payments \
     -H "Authorization: Bearer $GATEWAY_API_KEY" \
     -H "Content-Type: application/json" \
     -d '{"order_id":"ord_10042","user_id":123456789,"product_code":"pro_month","provider":"banka_bot","method":"sbp","amount_minor":49900,"currency":"RUB"}'
   ```
3. Статус: `GET /api/v1/payments/ord_10042` с тем же заголовком.
4. Замените `default_on_fulfill(order)` и `default_on_revoke(order, reason)` в
   `unified_payment_gateway.py` на вызов вашей БД/API.
5. После первого тестового платежа в RUBREK проверьте формат `amount` в вебхуке
   и переключите `RUBREK_AMOUNT_MODE` на `rub` или `minor`.

## Чек-лист перед боем

- [ ] **RUBREK `amount`:** сделать тестовый платёж на 10 ₽, проверить формат `amount` в вебхуке (рубли или копейки), затем включить `RUBREK_AMOUNT_MODE=rub` или `minor`.
- [ ] **BitPapa SDK:** `pip install bitpapa-pay` проходит, сигнатуры `create_crypto_invoice` и `create_fiat_invoice` совпадают с установленной версией.
- [ ] **1 воркер под SQLite:** uvicorn/Dockerfile/compose запущены с `--workers 1`.
- [ ] **HTTPS:** FastAPI за Nginx/Caddy с валидным сертификатом; вебхуки BANKA и RUBREK принимают только публичный HTTPS.
- [ ] **Rate limiting:** включён `limit_req` в `nginx.conf` на `/api/v1/` и `/webhooks/`.
- [ ] **Секреты:** `.env` заполнен, `GATEWAY_API_KEY` задан, ключи не в git; вебхуки URL прописаны в кабинетах BANKA и RUBREK.
- [ ] **Подписи и дубли вебхуков:** подписи BANKA (`X-Webhook-Signature`) и RUBREK (`X-Rubrek-Timestamp` + `X-Rubrek-Signature`) проверяются на сыром теле; повторное событие с тем же `event_id` не выдаёт товар и не меняет статусы дважды.

## Важно

- SQLite: запускать строго с `--workers 1` (уже задано в Dockerfile и compose).
- Секреты — только в `.env`, не в коде и не в git.
- Товар выдаётся только после подтверждения оплаты шлюзом (`on_fulfill`), не по
  клиентским коллбэкам.
- При возврате (`refund.paid`, ошибка выдачи Stars) вызывается `on_revoke`.
