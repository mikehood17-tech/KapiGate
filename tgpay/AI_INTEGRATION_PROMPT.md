# Промпт для интеграции платёжного шлюза ИИ-ассистентом

Ты интегрируешь готовый шлюз `unified_payment_gateway.py` в наш проект.
Соблюдай эти жёсткие правила:

1. Архитектура и комплаенс:
   - Для цифровых товаров и подписок ВНУТРИ Telegram используй только Telegram Stars (`XTR`, `provider_token=""`).
   - СБП, карты и USDT (`banka_bot`, `rubrek_pay`, `bitpapa_pay`) отправляй на внешний веб-домен через `POST /api/v1/payments`.
   - Никогда не выдавай товар по клиентским коллбэкам (`WebApp.openInvoice`) или кнопке «Я оплатил». Выдача — только в `on_fulfill(order)` после подтверждения шлюзом.

2. Безопасность и деньги:
   - Все секреты (`GATEWAY_API_KEY`, `BOT_TOKEN`, ключи и webhook-секреты провайдеров) читай только из `.env`.
   - Суммы передавай строго в `amount_minor` (целые копейки для RUB, центы для USD/EUR/USDT, целые звёзды для XTR). Никогда не используй float для денег.
   - Для каждого нового заказа генерируй уникальный `order_id` и сохраняй его на стороне клиента до вызова `POST /api/v1/payments` (при повторе с тем же `order_id` шлюз вернёт тот же счёт).

3. Интеграция:
   - Реализуй `on_fulfill(order)` идемпотентно: повторный вызов с тем же `order_id` не должен выдавать товар дважды.
   - Реализуй `on_revoke(order, reason)` для закрытия доступа при возвратах (`refund.paid`, `stars_refunded`).
   - Не добавляй второй воркер в uvicorn, пока используется SQLite (`--workers 1`).

## Чек-лист перед боем

- [ ] RUBREK `amount`: тестовый платёж на 10 ₽, проверить формат в вебхуке (рубли или копейки), затем выставить `RUBREK_AMOUNT_MODE=rub` или `minor`.
- [ ] BitPapa SDK: `pip install bitpapa-pay` проходит, сигнатуры `create_crypto_invoice` и `create_fiat_invoice` проверены.
- [ ] 1 воркер под SQLite: uvicorn/Dockerfile/compose с `--workers 1`.
- [ ] HTTPS: валидный сертификат перед FastAPI, вебхуки только по публичному HTTPS.
- [ ] Rate limiting: `limit_req` на `/api/v1/` и `/webhooks/`.
- [ ] Подписи и дубли вебхуков: BANKA (`X-Webhook-Signature`) и RUBREK (`X-Rubrek-Timestamp` + `X-Rubrek-Signature`) проверяются на сыром теле; повторное событие с тем же `event_id` не выдаёт товар и не меняет статусы дважды.
