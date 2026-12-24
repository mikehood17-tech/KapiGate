"""
ЕДИНЫЙ ПЛАТЁЖНЫЙ ШЛЮЗ: Telegram Stars (XTR) + BANKA BOT + RUBREK Pay + BitPapa Pay
================================================================================
Архитектура:
- Один файл объединяет Telegram-бота (aiogram 3) и HTTP-сервер (FastAPI).
- Внутри Telegram (бот / Mini App) цифровые товары продаются ТОЛЬКО за Stars (XTR),
  чтобы соблюсти правила Telegram, App Store и Google Play.
- СБП и USDT вынесены на внешний домен (эндпоинт /api/v1/payments + вебхуки).

5 правил защиты от потерь:
1. Раздельные статусы: payment_status (created -> awaiting_payment -> paid)
   и fulfillment_status (pending -> fulfilled / failed / refunded).
2. Идемпотентность: уникальный order_id и таблица processed_events (event_id).
3. Проверка суммы и валюты: хранение и сверка строго в минимальных единицах (Decimal / int).
4. Двойная проверка: для внешних шлюзов перед выдачей выполняется повторный GET-запрос статуса.
5. Секреты только в .env: все ключи и токены читаются из переменных окружения.

Версия 2: исправлены форматы запросов и вебхуков BANKA/RUBREK, гонки идемпотентности,
порядок отметки событий, авторизация REST API, возвраты/отказы провайдеров.

Зависимости для запуска:
pip install aiogram fastapi uvicorn httpx aiosqlite pydantic python-dotenv bitpapa-pay
"""

import asyncio
import hashlib
import hmac
import json
import logging
import os
import time
import uuid
from contextlib import asynccontextmanager
from decimal import Decimal, ROUND_HALF_UP
from enum import Enum
from typing import Any, Dict, Optional

import aiosqlite
import httpx
from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import Command
from aiogram.types import (
    LabeledPrice,
    Message,
    PreCheckoutQuery,
)
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from urllib.parse import quote

# Опциональный импорт BitPapa Pay SDK (если установлен)
try:
    from bitpapa_pay import BitpapaPay
    HAS_BITPAPA = True
except ImportError:
    HAS_BITPAPA = False

load_dotenv()
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("unified_gateway")


# ==============================================================================
# 1. КОНФИГУРАЦИЯ (ВСЕ СЕКРЕТЫ СТРОГО ИЗ .ENV)
# ==============================================================================
class Config:
    DB_PATH: str = os.getenv("DB_PATH", "payments.db")

    # Ключ для доступа к /api/v1/* (обязателен, если шлюз открыт в сеть)
    GATEWAY_API_KEY: str = os.getenv("GATEWAY_API_KEY", "")

    # Telegram Bot
    BOT_TOKEN: str = os.getenv("BOT_TOKEN", "")
    # Внешний домен вашего сайта для СБП/USDT (не открывать напрямую как оплату цифры в боте!)
    EXTERNAL_DOMAIN: str = os.getenv("EXTERNAL_DOMAIN", "https://pay.example.com").rstrip("/")
    # Куда возвращать покупателя после оплаты (адрес сайта KapiGate)
    KAPI_RETURN_URL: str = os.getenv("KAPI_RETURN_URL", "http://localhost:5173").rstrip("/")

    # BANKA BOT (СБП, карты, USDT)
    BANKA_API_URL: str = os.getenv("BANKA_API_URL", "https://api.banka.bot")
    BANKA_API_KEY: str = os.getenv("BANKA_API_KEY", "")  # bk_live_...
    BANKA_WEBHOOK_SECRET: str = os.getenv("BANKA_WEBHOOK_SECRET", "")  # whsec_...

    # RUBREK Pay (СБП QR -> USDT TRC-20)
    RUBREK_API_URL: str = os.getenv("RUBREK_API_URL", "https://pay.rubrek.com")
    RUBREK_API_KEY: str = os.getenv("RUBREK_API_KEY", "")
    RUBREK_WEBHOOK_SECRET: str = os.getenv("RUBREK_WEBHOOK_SECRET", "")

    # BitPapa Pay (Crypto & Fiat P2P)
    BITPAPA_API_TOKEN: str = os.getenv("BITPAPA_API_TOKEN", "")

    # Повторный GET-запрос статуса перед выдачей для внешних шлюзов
    DOUBLE_CHECK_ALWAYS: bool = os.getenv("DOUBLE_CHECK_ALWAYS", "true").lower() == "true"


# ==============================================================================
# 2. ЕДИНЫЕ СТАТУСЫ И МОДЕЛИ ДАННЫХ
# ==============================================================================
class PaymentStatus(str, Enum):
    CREATED = "created"
    AWAITING_PAYMENT = "awaiting_payment"
    PAID = "paid"
    EXPIRED = "expired"
    FAILED = "failed"
    CANCELLED = "cancelled"
    REFUNDED = "refunded"


class FulfillmentStatus(str, Enum):
    PENDING = "pending"
    FULFILLED = "fulfilled"
    FAILED = "failed"
    REFUNDED = "refunded"


class Provider(str, Enum):
    TELEGRAM_STARS = "telegram_stars"
    BANKA_BOT = "banka_bot"
    RUBREK_PAY = "rubrek_pay"
    BITPAPA_PAY = "bitpapa_pay"


class CreatePaymentRequest(BaseModel):
    order_id: str = Field(..., min_length=1, max_length=128, description="Уникальный ID заказа (ключ идемпотентности)")
    user_id: int = Field(..., description="Telegram user_id покупателя")
    product_code: str = Field(..., description="Код товара/подписки")
    provider: Provider
    amount_minor: int = Field(..., gt=0, description="Сумма в минимальных единицах (копейки/центы/звёзды)")
    currency: str = Field(..., description="XTR, RUB или USDT")
    description: str = Field(default="Оплата цифрового товара", max_length=250)
    method: Optional[str] = Field(default=None, description="Способ у провайдера: sbp/card/usdt (BANKA)")


class OrderConflict(Exception):
    """Тот же order_id, но другие параметры заказа."""


# ==============================================================================
# 3. ХРАНИЛИЩЕ SQLITE (ИДЕМПОТЕНТНОСТЬ, АУДИТ, РАЗДЕЛЬНЫЕ СТАТУСЫ)
# ==============================================================================
class PaymentRepository:
    """Асинхронный слой работы с БД: заказы и защита от дублей вебхуков."""

    def __init__(self, db_path: str):
        self.db_path = db_path

    async def init(self) -> None:
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute("""
                CREATE TABLE IF NOT EXISTS orders (
                    order_id TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    product_code TEXT NOT NULL,
                    provider TEXT NOT NULL,
                    external_id TEXT,
                    payment_url TEXT,
                    amount_minor INTEGER NOT NULL,
                    currency TEXT NOT NULL,
                    payment_status TEXT NOT NULL,
                    fulfillment_status TEXT NOT NULL,
                    telegram_charge_id TEXT,
                    error_reason TEXT,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                )
            """)
            await db.execute("""
                CREATE TABLE IF NOT EXISTS processed_events (
                    event_id TEXT PRIMARY KEY,
                    provider TEXT NOT NULL,
                    order_id TEXT,
                    processed_at INTEGER NOT NULL
                )
            """)
            await db.execute(
                "CREATE INDEX IF NOT EXISTS idx_orders_provider_external "
                "ON orders(provider, external_id)"
            )
            await db.commit()

    async def create_order(self, req: CreatePaymentRequest) -> Dict[str, Any]:
        """Идемпотентное создание заказа: тот же order_id + те же параметры -> существующий заказ."""
        now = int(time.time())
        async with aiosqlite.connect(self.db_path) as db:
            db.row_factory = aiosqlite.Row
            existing = await self._select(db, req.order_id)
            if existing:
                self._check_conflict(existing, req)
                return existing

            try:
                await db.execute(
                    """
                    INSERT INTO orders (
                        order_id, user_id, product_code, provider,
                        amount_minor, currency, payment_status, fulfillment_status,
                        created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        req.order_id,
                        req.user_id,
                        req.product_code,
                        req.provider.value,
                        req.amount_minor,
                        req.currency.upper(),
                        PaymentStatus.CREATED.value,
                        FulfillmentStatus.PENDING.value,
                        now,
                        now,
                    ),
                )
                await db.commit()
            except aiosqlite.IntegrityError:
                # Гонка двух одновременных запросов с одним order_id.
                row = await self._select(db, req.order_id)
                if not row:
                    raise
                self._check_conflict(row, req)
                return row

            row = await self._select(db, req.order_id)
            return row

    async def _select(self, db: aiosqlite.Connection, order_id: str) -> Optional[Dict[str, Any]]:
        cur = await db.execute("SELECT * FROM orders WHERE order_id = ?", (order_id,))
        row = await cur.fetchone()
        return dict(row) if row else None

    @staticmethod
    def _check_conflict(existing: Dict[str, Any], req: CreatePaymentRequest) -> None:
        same = (
            existing["user_id"] == req.user_id
            and existing["product_code"] == req.product_code
            and existing["provider"] == req.provider.value
            and existing["amount_minor"] == req.amount_minor
            and existing["currency"] == req.currency.upper()
        )
        if not same:
            raise OrderConflict(
                f"order_id '{req.order_id}' уже существует с другими параметрами заказа"
            )

    async def get_order(self, order_id: str) -> Optional[Dict[str, Any]]:
        async with aiosqlite.connect(self.db_path) as db:
            db.row_factory = aiosqlite.Row
            cur = await db.execute("SELECT * FROM orders WHERE order_id = ?", (order_id,))
            row = await cur.fetchone()
            return dict(row) if row else None

    async def get_order_by_external_id(self, provider: str, external_id: str) -> Optional[Dict[str, Any]]:
        async with aiosqlite.connect(self.db_path) as db:
            db.row_factory = aiosqlite.Row
            cur = await db.execute(
                "SELECT * FROM orders WHERE provider = ? AND external_id = ?",
                (provider, external_id),
            )
            row = await cur.fetchone()
            return dict(row) if row else None

    async def update_order(self, order_id: str, **fields: Any) -> None:
        if not fields:
            return
        fields["updated_at"] = int(time.time())
        columns = ", ".join(f"{k} = ?" for k in fields.keys())
        values = list(fields.values()) + [order_id]
        async with aiosqlite.connect(self.db_path) as db:
            await db.execute(f"UPDATE orders SET {columns} WHERE order_id = ?", values)
            await db.commit()

    async def try_mark_event_processed(self, event_id: str, provider: str, order_id: Optional[str]) -> bool:
        """Возвращает True, если событие новое. False — если дубль."""
        try:
            async with aiosqlite.connect(self.db_path) as db:
                await db.execute(
                    "INSERT INTO processed_events (event_id, provider, order_id, processed_at) VALUES (?, ?, ?, ?)",
                    (event_id, provider, order_id, int(time.time())),
                )
                await db.commit()
                return True
        except aiosqlite.IntegrityError:
            return False


# ==============================================================================
# 4. КРИПТОГРАФИЯ И ПРОВЕРКА ПОДПИСЕЙ ВЕБХУКОВ
# ==============================================================================
def verify_hmac_sha256_hex(secret: str, payload: bytes, received_signature: str) -> bool:
    """Безопасная проверка hex HMAC-SHA256 подписи на сыром теле запроса."""
    if not secret or not received_signature:
        return False
    expected = hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()
    cleaned_sig = received_signature.strip().lower()
    if cleaned_sig.startswith("sha256="):
        cleaned_sig = cleaned_sig[len("sha256="):]
    return hmac.compare_digest(expected, cleaned_sig)


def check_timestamp_freshness(timestamp_str: str, max_age_sec: int = 300) -> bool:
    """Защита от replay-атак: отклоняем события старше 5 минут."""
    try:
        ts = int(float(timestamp_str))
        return abs(int(time.time()) - ts) <= max_age_sec
    except (ValueError, TypeError):
        return False


def major_to_minor(value: Any) -> int:
    """RUB/USD/EUR из числа провайдера -> минимальные единицы без float-ошибок."""
    return int((Decimal(str(value)) * Decimal(100)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def minor_to_decimal(amount_minor: int, places: str = "0.01") -> Decimal:
    return (Decimal(amount_minor) / Decimal(100)).quantize(Decimal(places), rounding=ROUND_HALF_UP)


# ==============================================================================
# 5. АДАПТЕРЫ ВНЕШНИХ ШЛЮЗОВ (BANKA BOT, RUBREK PAY, BITPAPA PAY)
# ==============================================================================
BANKA_METHODS = {"sbp", "card", "usdt"}
RUBREK_CURRENCIES = {"RUB", "USD", "EUR"}


class BankaBotAdapter:
    """Адаптер BANKA BOT: СБП, карты, USDT."""

    def __init__(self, base_url: str, api_key: str, webhook_secret: str):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.webhook_secret = webhook_secret

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

    async def create_payment(
        self,
        order: Dict[str, Any],
        description: str,
        method: Optional[str] = None,
    ) -> Dict[str, Any]:
        # BANKA: amount — число в RUB (не строка), payer.user_id обязателен,
        # Idempotency-Key защищает от двойного списания при повторе запроса.
        payload: Dict[str, Any] = {
            "order_id": order["order_id"],
            "amount": float(minor_to_decimal(order["amount_minor"])),
            "currency": order["currency"],
            "description": description,
            "payer": {"user_id": str(order["user_id"])},
            "success_url": f"{Config.EXTERNAL_DOMAIN}/success?order_id={order['order_id']}",
            "fail_url": f"{Config.EXTERNAL_DOMAIN}/fail?order_id={order['order_id']}",
            "callback_url": f"{Config.EXTERNAL_DOMAIN}/webhooks/banka",
        }
        if method:
            payload["method"] = method

        headers = self._headers()
        headers["Idempotency-Key"] = order["order_id"]
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{self.base_url}/v1/payments",
                headers=headers,
                json=payload,
            )
            resp.raise_for_status()
            return resp.json()

    async def get_payment(self, external_id: str) -> Dict[str, Any]:
        """Двойная проверка статуса через GET."""
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{self.base_url}/v1/payments/{external_id}",
                headers=self._headers(),
            )
            resp.raise_for_status()
            return resp.json()

    def verify_webhook(self, raw_body: bytes, signature: str) -> bool:
        return verify_hmac_sha256_hex(self.webhook_secret, raw_body, signature)


class RubrekPayAdapter:
    """Адаптер RUBREK Pay: СБП QR -> USDT TRC-20."""

    def __init__(self, base_url: str, api_key: str, webhook_secret: str):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.webhook_secret = webhook_secret

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

    async def create_link(self, order: Dict[str, Any], description: str) -> Dict[str, Any]:
        payload = {
            "amount": float(minor_to_decimal(order["amount_minor"])),
            "currency": order["currency"],
            "orderId": order["order_id"],
            "description": description,
            "successUrl": f"{Config.EXTERNAL_DOMAIN}/success?order_id={order['order_id']}",
            "failUrl": f"{Config.EXTERNAL_DOMAIN}/fail?order_id={order['order_id']}",
            "reusable": False,
        }
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                f"{self.base_url}/v1/links",
                headers=self._headers(),
                json=payload,
            )
            resp.raise_for_status()
            return resp.json()

    async def get_transaction_by_order(self, order_id: str) -> Dict[str, Any]:
        """Двойная проверка статуса через GET /v1/transactions."""
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.get(
                f"{self.base_url}/v1/transactions",
                headers=self._headers(),
                params={"orderId": order_id, "limit": 50},
            )
            resp.raise_for_status()
            return resp.json()

    def verify_webhook(self, timestamp: str, raw_body: bytes, signature: str) -> bool:
        if not check_timestamp_freshness(timestamp):
            return False
        signed_payload = timestamp.encode("utf-8") + b"." + raw_body
        return verify_hmac_sha256_hex(self.webhook_secret, signed_payload, signature)


class BitpapaAdapter:
    """Адаптер BitPapa Pay SDK (крипто-инвойсы USDT и фиатные инвойсы RUB)."""

    def __init__(self, api_token: str):
        self.api_token = api_token

    async def create_invoice(self, order: Dict[str, Any], description: str) -> Dict[str, Any]:
        if not HAS_BITPAPA:
            raise RuntimeError("Пакет bitpapa-pay не установлен. Выполните: pip install bitpapa-pay")
        client = BitpapaPay(api_token=self.api_token)
        try:
            amount_dec = float(minor_to_decimal(order["amount_minor"]))
            if order["currency"] == "USDT":
                res = await client.create_crypto_invoice(
                    amount=amount_dec,
                    currency_code="USDT",
                    private_message=f"{description} (order #{order['order_id']})",
                    paid_button_name="callback",
                    paid_button_url=f"{Config.EXTERNAL_DOMAIN}/success?order_id={order['order_id']}",
                )
            else:
                res = await client.create_fiat_invoice(
                    accepted_crypto=["USDT"],
                    fiat_amount=amount_dec,
                    fiat_currency_code=order["currency"],
                    expiration_time=29,
                    merchant_invoice_id=order["order_id"],
                    paid_button_name="callback",
                    paid_button_url=f"{Config.EXTERNAL_DOMAIN}/success?order_id={order['order_id']}",
                )
            return res if isinstance(res, dict) else {"raw": str(res)}
        finally:
            await client.close()


# ==============================================================================
# 6. ЯДРО ШЛЮЗА (ВЫДАЧА ТОВАРА, АВТОВОЗВРАТ STARS, ОРКЕСТРАЦИЯ)
# ==============================================================================
class UnifiedPaymentService:
    def __init__(self, repo: PaymentRepository, bot: Optional[Bot] = None):
        self.repo = repo
        self.bot = bot
        self.banka = BankaBotAdapter(Config.BANKA_API_URL, Config.BANKA_API_KEY, Config.BANKA_WEBHOOK_SECRET)
        self.rubrek = RubrekPayAdapter(Config.RUBREK_API_URL, Config.RUBREK_API_KEY, Config.RUBREK_WEBHOOK_SECRET)
        self.bitpapa = BitpapaAdapter(Config.BITPAPA_API_TOKEN)

    async def fulfill_order(self, order: Dict[str, Any]) -> bool:
        """
        Выдача цифрового товара/подписки.
        Здесь должна быть ваша бизнес-логика (выдача ключа, активация подписки в БД).
        Если выдача падает -> статус FAILED и автовозврат (для Stars).
        """
        order_id = order["order_id"]
        if order["fulfillment_status"] == FulfillmentStatus.FULFILLED.value:
            logger.info("Заказ %s уже выдан (идемпотентный пропуск).", order_id)
            return True

        try:
            # --- ВАША ЛОГИКА ВЫДАЧИ ТОВАРА ---
            logger.info(
                "Выдача товара '%s' пользователю %s (заказ %s)",
                order["product_code"],
                order["user_id"],
                order_id,
            )
        except Exception as exc:
            logger.exception("Ошибка выдачи заказа %s: %s", order_id, exc)
            await self._fail_fulfillment(order, str(exc))
            return False

        # Уведомление не должно откатывать успешную выдачу, если бот заблокирован.
        if self.bot:
            try:
                await self.bot.send_message(
                    chat_id=order["user_id"],
                    text=(
                        f"Оплата по заказу `{order_id}` подтверждена!\n"
                        f"Товар `{order['product_code']}` активирован."
                    ),
                    parse_mode="Markdown",
                )
            except Exception as exc:
                logger.warning("Не удалось уведомить пользователя по заказу %s: %s", order_id, exc)

        await self.repo.update_order(
            order_id,
            fulfillment_status=FulfillmentStatus.FULFILLED.value,
            error_reason=None,
        )
        return True

    async def _fail_fulfillment(self, order: Dict[str, Any], reason: str) -> None:
        order_id = order["order_id"]
        await self.repo.update_order(
            order_id,
            fulfillment_status=FulfillmentStatus.FAILED.value,
            error_reason=reason[:500],
        )
        # Если оплата была через Telegram Stars — пробуем автоматический возврат
        if order["provider"] == Provider.TELEGRAM_STARS.value and order.get("telegram_charge_id"):
            await self.refund_stars(order["user_id"], order["telegram_charge_id"], order_id)

    async def refund_stars(self, user_id: int, charge_id: str, order_id: str) -> bool:
        """Нативный возврат Telegram Stars через Bot API."""
        if not self.bot:
            return False
        try:
            ok = await self.bot.refund_star_payment(
                user_id=user_id,
                telegram_payment_charge_id=charge_id,
            )
            if ok:
                await self.repo.update_order(
                    order_id,
                    payment_status=PaymentStatus.REFUNDED.value,
                    fulfillment_status=FulfillmentStatus.REFUNDED.value,
                )
                logger.info("Stars успешно возвращены по заказу %s", order_id)
            return bool(ok)
        except Exception as exc:
            logger.error("Не удалось вернуть Stars по заказу %s: %s", order_id, exc)
            return False

    def verify_amount_and_currency(
        self,
        order: Dict[str, Any],
        paid_amount_minor: int,
        paid_currency: str,
    ) -> bool:
        """Правило №3: недоплата или несовпадение валюты -> товар НЕ выдавать."""
        if paid_currency.upper() != order["currency"].upper():
            logger.warning(
                "Несовпадение валюты по %s: ждали %s, получили %s",
                order["order_id"],
                order["currency"],
                paid_currency,
            )
            return False
        if paid_amount_minor < order["amount_minor"]:
            logger.warning(
                "Недоплата по %s: ждали %s, получили %s",
                order["order_id"],
                order["amount_minor"],
                paid_amount_minor,
            )
            return False
        return True


# ==============================================================================
# 7. TELEGRAM-БОТ (НАТИВНЫЙ ПРИЁМ STARS XTR БЕЗ ПОСРЕДНИКОВ)
# ==============================================================================
def build_bot_router(repo: PaymentRepository, service: UnifiedPaymentService) -> Router:
    router = Router()

    @router.message(Command("start"))
    async def cmd_start(message: Message) -> None:
        await message.answer(
            "Добро пожаловать! Команды:\n"
            "/buy_stars — Оплатить подписку за 100 Telegram Stars (XTR)\n"
            "/terms — Условия использования\n"
            "/paysupport — Поддержка по оплатам"
        )

    @router.message(Command("terms"))
    async def cmd_terms(message: Message) -> None:
        await message.answer(
            "Условия: цифровой товар выдаётся автоматически после подтверждения оплаты. "
            "После получения доступа возврат не предусмотрен (кроме технических сбоев выдачи)."
        )

    @router.message(Command("paysupport"))
    async def cmd_paysupport(message: Message) -> None:
        await message.answer(
            "Если возникла проблема с оплатой Telegram Stars, отправьте сюда "
            "номер заказа и дату платежа. Споры обрабатываются продавцом."
        )

    @router.message(Command("buy_stars"))
    async def cmd_buy_stars(message: Message) -> None:
        """Отправка нативного счёта в XTR (provider_token строго пустой '')."""
        order_id = f"stars_{uuid.uuid4().hex[:12]}"
        amount_stars = 100

        req = CreatePaymentRequest(
            order_id=order_id,
            user_id=message.from_user.id,
            product_code="premium_30d",
            provider=Provider.TELEGRAM_STARS,
            amount_minor=amount_stars,
            currency="XTR",
            description="Премиум-доступ на 30 дней",
        )
        await repo.create_order(req)
        await repo.update_order(order_id, payment_status=PaymentStatus.AWAITING_PAYMENT.value)

        await message.answer_invoice(
            title="Премиум-доступ (30 дней)",
            description="Цифровая подписка внутри Telegram",
            payload=order_id,  # Связь с нашим заказом в БД
            provider_token="",  # ОБЯЗАТЕЛЬНО пустая строка для Stars (XTR)
            currency="XTR",
            prices=[LabeledPrice(label="Подписка 30 дней", amount=amount_stars)],
        )

    @router.pre_checkout_query()
    async def handle_pre_checkout(query: PreCheckoutQuery) -> None:
        """
        КРИТИЧНО: ответить в течение 10 секунд, иначе Telegram отменит платёж.
        Проверяем существование заказа, владельца, сумму и валюту.
        """
        order_id = query.invoice_payload
        order = await repo.get_order(order_id)
        if not order:
            await query.answer(ok=False, error_message="Заказ не найден.")
            return

        if order["provider"] != Provider.TELEGRAM_STARS.value:
            await query.answer(ok=False, error_message="Неверный способ оплаты.")
            return

        if order["user_id"] != query.from_user.id:
            await query.answer(ok=False, error_message="Заказ оформлен другим пользователем.")
            return

        if order["payment_status"] == PaymentStatus.PAID.value:
            await query.answer(ok=False, error_message="Заказ уже оплачен.")
            return

        if not service.verify_amount_and_currency(order, query.total_amount, query.currency):
            await query.answer(ok=False, error_message="Ошибка суммы или валюты.")
            return

        await query.answer(ok=True)

    @router.message(F.successful_payment)
    async def handle_successful_payment(message: Message) -> None:
        """Выдача товара СТРОГО после verified successful_payment от Telegram."""
        sp = message.successful_payment
        order_id = sp.invoice_payload
        charge_id = sp.telegram_payment_charge_id

        # Защита от дублей по charge_id
        is_new = await repo.try_mark_event_processed(
            event_id=f"tg_stars:{charge_id}",
            provider=Provider.TELEGRAM_STARS.value,
            order_id=order_id,
        )
        if not is_new:
            logger.info("Дубль successful_payment %s пропущен.", charge_id)
            return

        order = await repo.get_order(order_id)
        if not order:
            logger.error("Получен successful_payment для несуществующего заказа %s", order_id)
            return

        if order["user_id"] != message.from_user.id:
            logger.warning(
                "Платёж %s: user_id %s не совпадает с заказом %s (%s)",
                charge_id, message.from_user.id, order_id, order["user_id"],
            )

        if not service.verify_amount_and_currency(order, sp.total_amount, sp.currency):
            await repo.update_order(
                order_id,
                payment_status=PaymentStatus.FAILED.value,
                error_reason="amount_or_currency_mismatch",
            )
            await service.refund_stars(order["user_id"], charge_id, order_id)
            return

        # Фиксируем оплату и сохраняем telegram_payment_charge_id для возможных возвратов
        await repo.update_order(
            order_id,
            payment_status=PaymentStatus.PAID.value,
            telegram_charge_id=charge_id,
            error_reason=None,
        )
        updated_order = await repo.get_order(order_id)
        await service.fulfill_order(updated_order)

    return router


# ==============================================================================
# 8. FASTAPI: ЕДИНЫЙ REST API И ПРИЁМ ВЕБХУКОВ (СБП / USDT)
# ==============================================================================
repo = PaymentRepository(Config.DB_PATH)
bot = Bot(token=Config.BOT_TOKEN) if Config.BOT_TOKEN else None
dp = Dispatcher()
service = UnifiedPaymentService(repo=repo, bot=bot)


def require_gateway_auth(request: Request) -> None:
    """Bearer-ключ для /api/v1/*. Без настроенного ключа API закрыт."""
    expected = Config.GATEWAY_API_KEY
    if not expected:
        raise HTTPException(503, "GATEWAY_API_KEY is not configured")
    auth = request.headers.get("Authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else request.headers.get("X-API-Key", "")
    if not token or not hmac.compare_digest(token, expected):
        raise HTTPException(401, "Invalid API key")


@asynccontextmanager
async def lifespan(_: FastAPI):
    await repo.init()
    if not Config.GATEWAY_API_KEY:
        logger.warning("GATEWAY_API_KEY не задан — REST API /api/v1/* будет отвечать 503.")
    polling_task = None
    if bot:
        dp.include_router(build_bot_router(repo, service))
        polling_task = asyncio.create_task(dp.start_polling(bot))
        logger.info("Telegram-бот запущен в режиме long polling (Stars XTR).")
    else:
        logger.warning("BOT_TOKEN не задан — запущен только HTTP-шлюз (BANKA/RUBREK/BitPapa).")
    yield
    if polling_task:
        polling_task.cancel()
    if bot:
        await bot.session.close()


app = FastAPI(title="Unified Payment Gateway (Stars + SBP + USDT)", lifespan=lifespan)


@app.post("/api/v1/payments")
async def api_create_payment(
    req: CreatePaymentRequest,
    _: None = Depends(require_gateway_auth),
) -> Dict[str, Any]:
    """Единая точка создания платежа для BANKA BOT, RUBREK Pay и BitPapa Pay."""
    if req.provider == Provider.TELEGRAM_STARS:
        raise HTTPException(400, "Stars (XTR) создаются внутри Telegram через Bot API.")
    if req.provider == Provider.BANKA_BOT:
        if req.currency.upper() != "RUB":
            raise HTTPException(400, "BANKA BOT принимает только RUB")
        if req.method and req.method not in BANKA_METHODS:
            raise HTTPException(400, f"Допустимые method для BANKA: {sorted(BANKA_METHODS)}")
    if req.provider == Provider.RUBREK_PAY and req.currency.upper() not in RUBREK_CURRENCIES:
        raise HTTPException(400, f"Допустимые валюты RUBREK: {sorted(RUBREK_CURRENCIES)}")

    try:
        order = await repo.create_order(req)
    except OrderConflict as exc:
        raise HTTPException(409, str(exc))

    existing_response = {
        "order_id": order["order_id"],
        "provider": order["provider"],
        "external_id": order.get("external_id"),
        "payment_url": order.get("payment_url"),
        "payment_status": order["payment_status"],
        "fulfillment_status": order["fulfillment_status"],
    }
    if order["payment_status"] == PaymentStatus.PAID.value:
        existing_response["status"] = "already_paid"
        return existing_response
    # Идемпотентность: счёт уже создан у провайдера — не создаём второй.
    if order.get("external_id") and order.get("payment_url"):
        return existing_response

    try:
        if req.provider == Provider.BANKA_BOT:
            res = await service.banka.create_payment(order, req.description, method=req.method)
            ext_id = str(res.get("payment_id") or "")
            pay_url = res.get("payment_url")
        elif req.provider == Provider.RUBREK_PAY:
            res = await service.rubrek.create_link(order, req.description)
            ext_id = str(res.get("id") or "")
            pay_url = res.get("url")
        elif req.provider == Provider.BITPAPA_PAY:
            res = await service.bitpapa.create_invoice(order, req.description)
            ext_id = str(res.get("id") or res.get("invoice_id") or "")
            pay_url = res.get("url") or res.get("invoice_url")
        else:
            raise HTTPException(400, f"Неподдерживаемый провайдер: {req.provider}")

        if not ext_id or not pay_url:
            raise RuntimeError(f"Провайдер не вернул id/ссылку оплаты: {res}")

        await repo.update_order(
            order["order_id"],
            external_id=ext_id,
            payment_url=pay_url,
            payment_status=PaymentStatus.AWAITING_PAYMENT.value,
        )
        return {
            "order_id": order["order_id"],
            "provider": req.provider.value,
            "external_id": ext_id,
            "payment_url": pay_url,
            "payment_status": PaymentStatus.AWAITING_PAYMENT.value,
            "fulfillment_status": order["fulfillment_status"],
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Ошибка создания платежа %s: %s", req.order_id, exc)
        raise HTTPException(502, f"Ошибка провайдера: {exc}")


@app.get("/api/v1/payments/{order_id}")
async def api_get_payment(
    order_id: str,
    _: None = Depends(require_gateway_auth),
) -> Dict[str, Any]:
    order = await repo.get_order(order_id)
    if not order:
        raise HTTPException(404, "Заказ не найден")
    return order


@app.get("/success")
async def payment_success(order_id: str = "") -> RedirectResponse:
    """Возврат после оплаты: редирект на сайт KapiGate с номером заказа."""
    path = "/billing"
    if order_id:
        order = await repo.get_order(order_id)
        code = str((order or {}).get("product_code") or "")
        if code in {"day1", "day7", "day14", "day30"}:
            path = "/pricing"
        elif code in {"standard", "high"}:
            path = "/rpm"
    target = f"{Config.KAPI_RETURN_URL}{path}"
    if order_id:
        target += f"?tgpay={quote(order_id, safe='')}"
    return RedirectResponse(target, status_code=302)


@app.get("/fail")
async def payment_fail() -> RedirectResponse:
    """Отказ от оплаты: возвращаем на биллинг."""
    return RedirectResponse(f"{Config.KAPI_RETURN_URL}/billing", status_code=302)


def _parse_json_body(raw_body: bytes) -> Dict[str, Any]:
    try:
        data = json.loads(raw_body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise HTTPException(400, "Invalid JSON")
    if not isinstance(data, dict):
        raise HTTPException(400, "JSON object expected")
    return data


@app.post("/webhooks/banka")
async def webhook_banka(request: Request) -> Dict[str, str]:
    """Приём вебхука BANKA BOT с проверкой X-Webhook-Signature и двойным GET."""
    raw_body = await request.body()
    sig = request.headers.get("X-Webhook-Signature", "")
    if not service.banka.verify_webhook(raw_body, sig):
        raise HTTPException(401, "Invalid HMAC signature")

    payload = _parse_json_body(raw_body)
    event_id = str(payload.get("event_id") or "")
    event_type = str(payload.get("event_type") or "")
    payment = payload.get("payment") if isinstance(payload.get("payment"), dict) else {}
    ext_id = str(payment.get("payment_id") or "")
    order_id = payment.get("order_id")
    if not event_id or not event_type:
        raise HTTPException(400, "Missing event_id/event_type")

    order = await repo.get_order(order_id) if order_id else None
    if not order and ext_id:
        order = await repo.get_order_by_external_id(Provider.BANKA_BOT.value, ext_id)
    if not order:
        # Провайдер повторит доставку — возможно, заказ ещё создаётся.
        raise HTTPException(503, "Order not found yet")

    if event_type != "payment.paid":
        terminal = {
            "payment.expired": PaymentStatus.EXPIRED,
            "payment.cancelled": PaymentStatus.CANCELLED,
            "payment.failed": PaymentStatus.FAILED,
            "payment.underpaid": PaymentStatus.FAILED,
        }
        new_status = terminal.get(event_type)
        if new_status:
            if await repo.try_mark_event_processed(f"banka:{event_id}", Provider.BANKA_BOT.value, order["order_id"]):
                reason = (payment.get("failure") or {}).get("reason") or event_type
                await repo.update_order(order["order_id"], payment_status=new_status.value, error_reason=str(reason))
                logger.info("BANKA: заказ %s -> %s (%s)", order["order_id"], new_status.value, reason)
        return {"status": "ignored"}

    # Правило №4: Двойная проверка статуса через GET перед выдачей
    if Config.DOUBLE_CHECK_ALWAYS:
        try:
            remote = await service.banka.get_payment(ext_id)
        except httpx.HTTPError as exc:
            logger.error("BANKA GET %s не удался: %s", ext_id, exc)
            raise HTTPException(503, "Provider status check failed")
        if remote.get("status") != "paid":
            raise HTTPException(503, "Payment not confirmed by GET")

    if str(payment.get("currency", "")).upper() != order["currency"].upper():
        raise HTTPException(400, "Currency mismatch")
    paid_minor = major_to_minor(payment.get("amount"))
    # amount — цена магазина (без amount_total), поэтому сверка точная.
    if paid_minor != order["amount_minor"]:
        raise HTTPException(400, "Amount mismatch")

    if not await repo.try_mark_event_processed(f"banka:{event_id}", Provider.BANKA_BOT.value, order["order_id"]):
        return {"status": "duplicate_ignored"}

    await repo.update_order(order["order_id"], payment_status=PaymentStatus.PAID.value, error_reason=None)
    await service.fulfill_order(await repo.get_order(order["order_id"]))
    return {"status": "ok"}


@app.post("/webhooks/rubrek")
async def webhook_rubrek(request: Request) -> Dict[str, str]:
    """Приём вебхука RUBREK Pay с проверкой X-Rubrek-Timestamp и X-Rubrek-Signature."""
    raw_body = await request.body()
    ts = request.headers.get("X-Rubrek-Timestamp", "")
    sig = request.headers.get("X-Rubrek-Signature", "")
    if not service.rubrek.verify_webhook(ts, raw_body, sig):
        raise HTTPException(401, "Invalid signature or expired timestamp")

    payload = _parse_json_body(raw_body)
    event_type = str(payload.get("event") or "")
    order_id = payload.get("orderId")
    tx_id = str(payload.get("id") or "")
    event_key = f"rubrek:{tx_id}:{event_type}"
    if not event_type or not tx_id:
        raise HTTPException(400, "Missing event/id")

    order = await repo.get_order(order_id) if order_id else None
    if not order:
        raise HTTPException(503, "Order not found yet")

    if event_type == "payment.paid":
        if payload.get("status") != "paid":
            raise HTTPException(400, "Event status is not paid")
        # Правило №4: двойная проверка по списку транзакций
        if Config.DOUBLE_CHECK_ALWAYS:
            try:
                tx_data = await service.rubrek.get_transaction_by_order(order_id)
            except httpx.HTTPError as exc:
                logger.error("RUBREK GET транзакций %s не удался: %s", order_id, exc)
                raise HTTPException(503, "Provider status check failed")
            transactions = tx_data.get("transactions", []) if isinstance(tx_data, dict) else []
            paid_found = any(
                t.get("orderId") == order_id
                and t.get("kind", "payment") == "payment"
                and t.get("status") == "paid"
                for t in transactions
                if isinstance(t, dict)
            )
            if not paid_found:
                raise HTTPException(503, "Payment not confirmed by GET")

        if not await repo.try_mark_event_processed(event_key, Provider.RUBREK_PAY.value, order_id):
            return {"status": "duplicate_ignored"}

        await repo.update_order(order["order_id"], payment_status=PaymentStatus.PAID.value, error_reason=None)
        await service.fulfill_order(await repo.get_order(order["order_id"]))
        return {"status": "ok"}

    if event_type == "payment.declined":
        if await repo.try_mark_event_processed(event_key, Provider.RUBREK_PAY.value, order_id):
            await repo.update_order(
                order["order_id"],
                payment_status=PaymentStatus.FAILED.value,
                error_reason=str(payload.get("error") or "payment_declined"),
            )
        return {"status": "updated"}

    if event_type == "refund.paid":
        if await repo.try_mark_event_processed(event_key, Provider.RUBREK_PAY.value, order_id):
            await repo.update_order(
                order["order_id"],
                payment_status=PaymentStatus.REFUNDED.value,
                fulfillment_status=FulfillmentStatus.REFUNDED.value,
            )
            logger.info("RUBREK: возврат по заказу %s — доступ нужно отозвать.", order["order_id"])
        return {"status": "updated"}

    return {"status": f"ignored_{event_type}"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("unified_payment_gateway_stars_sbp_usdt:app", host="0.0.0.0", port=8000, reload=False)
