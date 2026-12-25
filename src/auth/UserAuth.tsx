import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { captureReferralFromUrl, getStoredReferralCode } from './referral'
import { userApi, type CustomerUser } from './userApi'

import { BrandName } from '../components/BrandName'
import '../admin/AdminAuth.css'
import './UserAuth.css'

type GateProps = {
  variant: 'gate'
  children: (user: CustomerUser, actions: { logout: () => Promise<void>; refresh: () => Promise<void> }) => ReactNode
}

type PageProps = {
  variant: 'page'
  initialMode: 'login' | 'register'
}

type UserAuthProps = GateProps | PageProps

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.2 6.1 29.4 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-20c0-1.2-.1-2.3-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34.2 6.1 29.4 4 24 4 16.3 4 9.6 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.3 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.5l.1.1 6.2 5.2C39.2 37 44 32.5 44 24c0-1.2-.1-2.3-.4-3.5z" />
    </svg>
  )
}

function TelegramIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M21.94 4.3 18.6 20.05c-.25 1.12-.91 1.4-1.84.87l-5.1-3.76-2.46 2.37c-.27.27-.5.5-1.03.5l.37-5.2 9.45-8.54c.41-.37-.09-.57-.64-.2L6.67 13.1l-5.03-1.57C.55 11.22.52 10.4 1.73 9.86L20.53 2.6c.92-.34 1.72.22 1.41 1.7z" />
    </svg>
  )
}

function publicAuthError(raw: string) {
  return raw
}

export function UserAuth(props: UserAuthProps) {
  const location = useLocation()
  const [user, setUser] = useState<CustomerUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [googleEnabled, setGoogleEnabled] = useState(false)
  const [magicEnabled, setMagicEnabled] = useState(true)
  const [telegramEnabled, setTelegramEnabled] = useState(false)

  const [error, setError] = useState('')
  const [activeReferralCode, setActiveReferralCode] = useState<string | null>(() => getStoredReferralCode())

  const [magicEmail, setMagicEmail] = useState('')
  const [magicBusy, setMagicBusy] = useState(false)
  const [magicNotice, setMagicNotice] = useState('')
  const [devLink, setDevLink] = useState('')

  const [tgBusy, setTgBusy] = useState(false)
  const [tgCode, setTgCode] = useState('')
  const [tgUrl, setTgUrl] = useState('')
  const [tgNotice, setTgNotice] = useState('')

  async function refresh() {
    const data = await userApi.me()
    setUser(data.user)
  }

  useEffect(() => {
    userApi.me().then((data) => setUser(data.user)).catch(() => setUser(null)).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    userApi
      .authChallenge()
      .then((data) => {
        setGoogleEnabled(Boolean(data.googleEnabled))
        setMagicEnabled(Boolean(data.magicLinkEnabled ?? data.emailConfigured ?? true))
        setTelegramEnabled(Boolean(data.telegramEnabled))
      })
      .catch(() => {
        setGoogleEnabled(false)
        setTelegramEnabled(false)
      })
  }, [])

  useEffect(() => {
    const code = captureReferralFromUrl() || getStoredReferralCode()
    if (code) setActiveReferralCode(code)
    const params = new URLSearchParams(window.location.search)
    const authError = params.get('auth_error')
    if (!authError) return
    setError(publicAuthError(authError))
    params.delete('auth_error')
    const next = `${window.location.pathname}${params.toString() ? `?${params}` : ''}${window.location.hash}`
    window.history.replaceState({}, '', next)
  }, [])

  useEffect(() => {
    if (!tgCode) return
    let cancelled = false
    const timer = window.setInterval(async () => {
      try {
        const result = await userApi.telegramLoginStatus(tgCode)
        if (cancelled) return
        if (result.status === 'confirmed') {
          cancelled = true
          window.clearInterval(timer)
          setTgNotice('Вход выполнен, открываем кабинет…')
          window.location.href = result.isNew ? '/overview?signed_up=1' : '/overview'
        } else if (result.status === 'expired' || result.status === 'invalid' || result.status === 'suspended') {
          cancelled = true
          window.clearInterval(timer)
          setTgCode('')
          setTgUrl('')
          setTgNotice(result.error || 'Ссылка для входа в Telegram устарела. Попробуйте ещё раз.')
        }
      } catch {
        // Transient network errors: keep polling.
      }
    }, 2000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [tgCode])

  async function logout() {
    try {
      await userApi.logout()
    } catch {
      // Clear local state even if the network request fails.
    }
    setUser(null)
  }

  async function submitMagic(event: FormEvent) {
    event.preventDefault()
    if (magicBusy) return
    setError('')
    setMagicNotice('')
    setDevLink('')
    const email = magicEmail.trim().toLowerCase()
    if (!email) {
      setError('Укажите email')
      return
    }
    setMagicBusy(true)
    try {
      const result = await userApi.magicRequest(email)
      setMagicNotice(result.message || 'Ссылка для входа отправлена на email.')
      if (result.devLink) setDevLink(result.devLink)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось отправить ссылку')
    } finally {
      setMagicBusy(false)
    }
  }

  async function startTelegram() {
    if (tgBusy) return
    setError('')
    setTgNotice('')
    setTgBusy(true)
    try {
      const result = await userApi.telegramLoginStart()
      setTgCode(result.code)
      setTgUrl(result.botUrl)
      window.open(result.botUrl, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось начать вход через Telegram')
    } finally {
      setTgBusy(false)
    }
  }

  if (loading) return <div className="admin-loading">Проверяем сессию…</div>

  if (props.variant === 'gate') {
    if (!user) return <Navigate to="/login" replace state={{ from: location }} />
    return <>{props.children(user, { logout, refresh })}</>
  }

  if (user) {
    const target = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/overview'
    return <Navigate to={target} replace />
  }

  const registering = props.initialMode === 'register'
  const hasAnyMethod = googleEnabled || magicEnabled || telegramEnabled

  return (
    <main className="auth-shell">
      <aside className="auth-rail">
        <Link to="/" className="auth-rail-brand">
          <img src="/brand/mark.png" alt="" />
          <span><BrandName /></span>
        </Link>
        <div className="auth-rail-copy">
          <p className="auth-rail-kicker">Один ключ</p>
          <h2>Все модели. Один баланс.</h2>
          <ul>
            <li>Base URL, совместимый с OpenAI</li>
            <li>Предоплатный кошелёк, без абонплаты</li>
          </ul>
        </div>
      </aside>

      <section className="auth-panel">
        <div className="auth-panel-inner">
          <Link to="/" className="auth-mobile-brand">
            <img src="/brand/mark.png" alt="" />
            <span><BrandName /></span>
          </Link>

          <p className="auth-kicker">{registering ? 'Создание аккаунта' : 'Вход'}</p>
          <h1>{registering ? 'Создайте аккаунт' : 'Вход в кабинет'}</h1>
          <p className="auth-lead">
            Выберите удобный способ. Если аккаунта ещё нет, он будет создан автоматически.
          </p>

          {error ? <p className="auth-error" role="alert">{error}</p> : null}

          {activeReferralCode ? (
            <div className="user-auth-referral-tag">
              <span>Реферал <strong>{activeReferralCode}</strong></span>
            </div>
          ) : null}

          <div className="auth-methods">
            {magicEnabled ? (
              <form className="auth-magic-form" onSubmit={submitMagic}>
                <label className="auth-field-label" htmlFor="auth-magic-email">Вход по email</label>
                <div className="auth-magic-row">
                  <input
                    id="auth-magic-email"
                    className="input"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={magicEmail}
                    onChange={(event) => setMagicEmail(event.target.value)}
                    disabled={magicBusy}
                  />
                  <button className="btn btn-primary" type="submit" disabled={magicBusy}>
                    {magicBusy ? 'Отправляем…' : 'Получить ссылку'}
                  </button>
                </div>
                {magicNotice ? (
                  <p className="auth-magic-note" role="status">
                    {magicNotice}
                    {devLink ? (
                      <>
                        {' '}
                        <a href={devLink}>Открыть ссылку для входа</a>
                      </>
                    ) : null}
                  </p>
                ) : (
                  <p className="auth-magic-note">Пришлём ссылку для входа — она действует 15 минут.</p>
                )}
              </form>
            ) : null}

            {magicEnabled && (telegramEnabled || googleEnabled) ? (
              <div className="auth-divider"><span>или</span></div>
            ) : null}

            {telegramEnabled ? (
              <button className="auth-telegram" type="button" onClick={startTelegram} disabled={tgBusy}>
                <TelegramIcon />
                {tgBusy ? 'Готовим ссылку…' : 'Войти через Telegram'}
              </button>
            ) : null}

            {tgCode && tgUrl ? (
              <p className="auth-magic-note" role="status">
                Откройте бота и нажмите Start —{' '}
                <a href={tgUrl} target="_blank" rel="noreferrer">открыть Telegram</a>. Вход завершится автоматически.
              </p>
            ) : null}
            {tgNotice ? <p className="auth-magic-note" role="status">{tgNotice}</p> : null}

            {googleEnabled ? (
              <a className="auth-google" href="/api/user/auth/google">
                <GoogleIcon />
                Продолжить с Google
              </a>
            ) : null}

            {!hasAnyMethod ? (
              <p className="auth-error">Способы входа временно недоступны.</p>
            ) : null}
          </div>

          <p className="auth-switch">
            {registering ? 'Уже есть аккаунт?' : 'Впервые здесь?'}
            {' '}
            <Link to={registering ? '/login' : '/register'}>
              {registering ? 'Войти' : 'Создать аккаунт'}
            </Link>
          </p>
        </div>
      </section>
    </main>
  )
}
