import { useEffect, useMemo, useState } from 'react'
import { adminApi } from '../api'
import type { ApiKeyRecord } from '../types'
import {
  AdminPageHeader,
  ConfirmModal,
  EmptyState,
  formatDate,
  SearchField,
  StatusBadge,
  useAdminMutation,
} from '../AdminShared'
// formatTokens
import { IconKey } from '../Icons'
import './AdminPages.css'

export function AdminApiKeys() {
  const [keys, setKeys] = useState<ApiKeyRecord[]>([])
  const [query, setQuery] = useState('')
  const [target, setTarget] = useState<ApiKeyRecord | null>(null)

  const refresh = () => {
    adminApi.apiKeys().then((data) => setKeys(data.keys)).catch(() => undefined)
  }
  useEffect(refresh, [])
  const { run, busy } = useAdminMutation(refresh)

  const filtered = useMemo(
    () =>
      keys.filter((key) =>
        `${key.name} ${key.email} ${key.prefix} ${key.status}`.toLowerCase().includes(query.toLowerCase().trim()),
      ),
    [keys, query],
  )

  return (
    <div className="admin-page">
      <AdminPageHeader
        title="API-ключи"
        description="Просмотр и отзыв активных ключей клиентов. Полные секреты здесь не отображаются."
        actions={<SearchField value={query} onChange={setQuery} placeholder="Поиск ключей…" />}
      />

      <div className="admin-card admin-table-wrap">
        {filtered.length === 0 ? (
          <EmptyState
            title="API-ключей пока нет"
            description="Здесь появятся ключи, созданные пользователями в личном кабинете."
          />
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Ключ</th>
                <th>Владелец</th>
                <th>Расход</th>
                <th>Создан</th>
                <th>Последнее использование</th>
                <th>Статус</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((key) => (
                <tr key={key.id}>
                  <td>
                    <div className="table-person">
                      <span className="provider-logo">
                        <IconKey size={15} />
                      </span>
                      <div>
                        <strong>{key.name}</strong>
                        <code className="table-code">{key.prefix}</code>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div>
                      <strong>{key.email}</strong>
                      <small>{key.user_id}</small>
                    </div>
                  </td>
                  <td>
                    <div>
                      <strong>{(key.spent_tokens ?? 0).toLocaleString()} tok</strong>
                      <small>
                        {key.spend_limit_tokens == null
                          ? 'Без лимита'
                          : `из ${(key.spend_limit_tokens).toLocaleString()} токенов`}
                      </small>
                    </div>
                  </td>
                  <td>{formatDate(key.created_at)}</td>
                  <td>{formatDate(key.last_used_at)}</td>
                  <td>
                    <StatusBadge value={key.status} />
                  </td>
                  <td className="table-actions">
                    <button
                      className="btn btn-danger btn-sm"
                      type="button"
                      disabled={busy || key.status === 'revoked'}
                      onClick={() => setTarget(key)}
                    >
                      Отозвать
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {target ? (
        <ConfirmModal
          title="Отозвать API-ключ?"
          description={`${target.name} · ${target.prefix} перестанет работать сразу.`}
          onClose={() => setTarget(null)}
          onConfirm={() => {
            const key = target
            setTarget(null)
            void run(() => adminApi.updateKey(key.id, { status: 'revoked' }), 'API-ключ отозван')
          }}
        />
      ) : null}
    </div>
  )
}
