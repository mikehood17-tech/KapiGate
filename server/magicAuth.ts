import { createHash, randomBytes } from 'node:crypto'
import { db, id, nowIso } from './db.js'
import { mailConfigured, sendMail } from './mailer.js'

export const MAGIC_LINK_TTL_MS = 15 * 60 * 1000

db.exec(`
  CREATE TABLE IF NOT EXISTS magic_link_tokens (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL,
    request_ip TEXT
  )
`)

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex')
}

export function magicLinkConfigured() {
  return mailConfigured()
}

export function createMagicLinkToken(email: string, requestIp: string) {
  const token = randomBytes(32).toString('base64url')
  const now = Date.now()
  const expiresAt = new Date(now + MAGIC_LINK_TTL_MS).toISOString()
  // Drop stale rows so the table stays small.
  db.prepare('DELETE FROM magic_link_tokens WHERE expires_at < ?').run(new Date(now - 24 * 60 * 60 * 1000).toISOString())
  db.prepare(
    'INSERT INTO magic_link_tokens (id, email, token_hash, expires_at, used_at, created_at, request_ip) VALUES (?, ?, ?, ?, NULL, ?, ?)',
  ).run(id('magic'), email, hashToken(token), expiresAt, nowIso(), requestIp || null)
  return token
}

export type MagicLinkConsumeResult =
  | { ok: true; email: string }
  | { ok: false; reason: 'invalid' | 'expired' | 'used' }

export function consumeMagicLinkToken(token: string): MagicLinkConsumeResult {
  const tokenHash = hashToken(token)
  const row = db
    .prepare('SELECT id, email, expires_at, used_at FROM magic_link_tokens WHERE token_hash = ?')
    .get(tokenHash) as { id: string; email: string; expires_at: string; used_at: string | null } | undefined
  if (!row) return { ok: false, reason: 'invalid' }
  if (row.used_at) return { ok: false, reason: 'used' }
  if (Date.parse(row.expires_at) <= Date.now()) return { ok: false, reason: 'expired' }
  db.prepare('UPDATE magic_link_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL').run(nowIso(), row.id)
  return { ok: true, email: row.email }
}

export function magicLinkUrl(token: string) {
  const site = (process.env.SITE_URL || 'http://127.0.0.1:5173').replace(/\/$/, '')
  return `${site}/api/user/auth/magic/verify?token=${encodeURIComponent(token)}`
}

export async function sendMagicLinkEmail(email: string, link: string, siteName: string) {
  const minutes = Math.round(MAGIC_LINK_TTL_MS / 60000)
  const subject = `Вход в ${siteName}`
  const text = [
    `Здравствуйте!`,
    ``,
    `Чтобы войти в ${siteName}, откройте эту ссылку (действует ${minutes} минут):`,
    link,
    ``,
    `Если вы не запрашивали вход, просто проигнорируйте это письмо.`,
  ].join('\n')
  await sendMail({ to: email, subject, text })
}
