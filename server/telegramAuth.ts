import { randomBytes } from 'node:crypto'
import { db, nowIso } from './db.js'

export const TELEGRAM_LOGIN_TTL_MS = 10 * 60 * 1000

db.exec(`
  CREATE TABLE IF NOT EXISTS telegram_login_codes (
    code TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'pending',
    telegram_id TEXT,
    telegram_username TEXT,
    telegram_first_name TEXT,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    confirmed_at TEXT,
    consumed_at TEXT
  )
`)

let cachedBotUsername = ''
let pollingStarted = false

export function telegramBotToken() {
  return process.env.TELEGRAM_BOT_TOKEN?.trim() || ''
}

export function telegramBotUsername() {
  return (process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') || cachedBotUsername).replace(/^@/, '')
}

export function telegramLoginConfigured() {
  return Boolean(telegramBotToken() && telegramBotUsername())
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function telegramApi<T>(method: string, body?: Record<string, unknown>): Promise<T | null> {
  const token = telegramBotToken()
  if (!token) return null
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(40_000),
    })
    const data = (await response.json().catch(() => null)) as { ok?: boolean; result?: T } | null
    return data?.ok ? (data.result ?? null) : null
  } catch {
    return null
  }
}

async function refreshBotUsername() {
  if (telegramBotUsername()) return
  const me = await telegramApi<{ username?: string }>('getMe')
  if (me?.username) cachedBotUsername = me.username
}

export function createTelegramLoginCode() {
  // One-time opaque code: 32 hex characters are safe in a Telegram /start payload.
  const code = randomBytes(16).toString('hex')
  const now = Date.now()
  const expiresAt = new Date(now + TELEGRAM_LOGIN_TTL_MS).toISOString()
  db.prepare('DELETE FROM telegram_login_codes WHERE expires_at < ?').run(new Date(now - 24 * 60 * 60 * 1000).toISOString())
  db.prepare(
    'INSERT INTO telegram_login_codes (code, status, created_at, expires_at) VALUES (?, \'pending\', ?, ?)',
  ).run(code, nowIso(), expiresAt)
  return code
}

export function telegramLoginHint(code: string) {
  const username = telegramBotUsername()
  if (!username) return null
  return `https://t.me/${username}?start=login_${code}`
}

export type TelegramLoginRow = {
  code: string
  status: 'pending' | 'confirmed' | 'consumed'
  telegram_id: string | null
  telegram_username: string | null
  telegram_first_name: string | null
  expires_at: string
}

export function getTelegramLoginRow(code: string): TelegramLoginRow | undefined {
  return db
    .prepare(
      'SELECT code, status, telegram_id, telegram_username, telegram_first_name, expires_at FROM telegram_login_codes WHERE code = ?',
    )
    .get(code) as TelegramLoginRow | undefined
}

export function markTelegramCodeConsumed(code: string) {
  db.prepare('UPDATE telegram_login_codes SET status = \'consumed\', consumed_at = ? WHERE code = ?').run(nowIso(), code)
}

function extractLoginCode(text: string): string | null {
  const match = /^\/start(?:@\S+)?(?:\s+login_([a-f0-9]{8,64}))?$/i.exec(text.trim())
  return match?.[1]?.toLowerCase() ?? null
}

async function handleTelegramUpdate(update: {
  message?: {
    chat?: { id?: number }
    from?: { id?: number; username?: string; first_name?: string; last_name?: string }
    text?: string
  }
}) {
  const message = update.message
  const code = message?.text ? extractLoginCode(message.text) : null
  const chatId = message?.chat?.id
  const from = message?.from
  if (!code || !chatId || !from?.id) return

  const row = getTelegramLoginRow(code)
  if (!row || row.status !== 'pending' || Date.parse(row.expires_at) <= Date.now()) {
    await telegramApi('sendMessage', {
      chat_id: chatId,
      text: 'Ссылка для входа устарела. Запросите новую на сайте.',
    })
    return
  }

  const firstName = [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || from.username || 'Telegram'
  db.prepare(
    `UPDATE telegram_login_codes
     SET status = 'confirmed', telegram_id = ?, telegram_username = ?, telegram_first_name = ?, confirmed_at = ?
     WHERE code = ? AND status = 'pending'`,
  ).run(String(from.id), from.username ?? null, firstName, nowIso(), code)

  await telegramApi('sendMessage', {
    chat_id: chatId,
    text: 'Вход подтверждён. Вернитесь в браузер — вы уже в кабинете.',
  })
}

async function pollUpdates(token: string) {
  let offset = 0
  for (;;) {
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${token}/getUpdates?timeout=25&offset=${offset}&allowed_updates=${encodeURIComponent(JSON.stringify(['message']))}`,
        { signal: AbortSignal.timeout(40_000) },
      )
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; result?: Array<{ update_id: number; message?: Parameters<typeof handleTelegramUpdate>[0]['message'] }> }
        | null
      if (!data?.ok) {
        await sleep(5000)
        continue
      }
      for (const update of data.result ?? []) {
        offset = Math.max(offset, update.update_id + 1)
        await handleTelegramUpdate(update)
      }
    } catch {
      await sleep(3000)
    }
  }
}

/** Starts the long-polling loop once. No-op when TELEGRAM_BOT_TOKEN is not set. */
export function startTelegramBot() {
  if (pollingStarted) return
  const token = telegramBotToken()
  if (!token) return
  pollingStarted = true
  void (async () => {
    await refreshBotUsername()
    await pollUpdates(token)
  })()
}

/** Retrieves the bot username lazily for the auth challenge endpoint. */
export async function ensureTelegramBotUsername() {
  if (telegramBotUsername()) return telegramBotUsername()
  if (!telegramBotToken()) return ''
  await refreshBotUsername()
  return telegramBotUsername()
}
