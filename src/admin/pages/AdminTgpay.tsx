import { useCallback, useEffect, useMemo, useState } from 'react'
import { adminApi, type AdminTgpayOrder } from '../api'
import { AdminPageHeader, EmptyState, formatDate, SearchField, StatusBadge, useAdminMutation } from '../AdminShared'
import { IconRefresh } from '../Icons'
import './AdminPages.css'

const PURPOSE_LABEL: Record<string, string> = {
  wallet_topup: 'РљРѕС€РµР»С‘Рє',
  subscription: 'РџРѕРґРїРёСЃРєР°',
  rpm: 'RPM',
}

function rub(amountMinor: number): string {
  return `${(amountMinor / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 })} в‚Ѕ`
}

export function AdminTgpay() {
  const [orders, setOrders] = useState<AdminTgpayOrder[]>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      const data = await adminApi.tgpayOrders()
      setOrders(data.orders)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const { run, busy } = useAdminMutation(load)

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim()
    if (!q) return orders
    return orders.filter((o) =>
      `${o.order_id} ${o.user_email ?? ''} ${o.user_name ?? ''} ${o.purpose} ${o.product_code} ${o.payment_status}`
        .toLowerCase()
        .includes(q),
    )
  }, [orders, query])

  return (
    <div className="admin-page">
      <AdminPageHeader
        title="РџР»Р°С‚РµР¶Рё TG-PAY (в‚Ѕ)"
        description="Р—Р°РєР°Р·С‹ РІ СЂСѓР±Р»СЏС… С‡РµСЂРµР· РЎР‘Рџ/BANKA. РЎС‚Р°С‚СѓСЃ СЃРІРµСЂСЏРµС‚СЃСЏ СЃ С€Р»СЋР·РѕРј; РїСЂРё РІРѕР·РІСЂР°С‚Рµ Р°РєРєР°СѓРЅС‚ Р±Р»РѕРєРёСЂСѓРµС‚СЃСЏ Р°РІС‚РѕРјР°С‚РёС‡РµСЃРєРё вЂ” СЂР°Р·Р±Р»РѕРєРёСЂСѓР№С‚Рµ РІ СЂР°Р·РґРµР»Рµ В«РџРѕР»СЊР·РѕРІР°С‚РµР»РёВ» РїРѕСЃР»Рµ СЂР°Р·Р±РѕСЂР°."
        actions={<SearchField value={query} onChange={setQuery} placeholder="РџРѕРёСЃРє РїРѕ Р·Р°РєР°Р·Сѓ, email, СЃС‚Р°С‚СѓСЃСѓвЂ¦" />}
      />

      <div className="admin-card admin-table-wrap">
        {loading ? null : filtered.length === 0 ? (
          <EmptyState title="Р—Р°РєР°Р·РѕРІ РЅРµС‚" description="РћРїР»Р°С‚С‹ РІ в‚Ѕ С‡РµСЂРµР· TG-PAY РїРѕСЏРІСЏС‚СЃСЏ Р·РґРµСЃСЊ." />
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Р—Р°РєР°Р·</th>
                <th>РџРѕР»СЊР·РѕРІР°С‚РµР»СЊ</th>
                <th>РџСЂРѕРґСѓРєС‚</th>
                <th>Р¦РµРЅР° СЃР°Р№С‚Р°</th>
                <th>Рљ РѕРїР»Р°С‚Рµ</th>
                <th>РЎС‚Р°С‚СѓСЃ С€Р»СЋР·Р°</th>
                <th>Р’С‹РґР°С‡Р°</th>
                <th>РЎРѕР·РґР°РЅ</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => (
                <tr key={o.order_id}>
                  <td>
                    <code>{o.order_id}</code>
                  </td>
                  <td>
                    <div>{o.user_email ?? o.user_id}</div>
                    {o.user_name ? <small>{o.user_name}</small> : null}
                    {o.user_status === 'suspended' ? (
                      <div>
                        <StatusBadge value="suspended" />
                      </div>
                    ) : null}
                  </td>
                  <td>
                    {PURPOSE_LABEL[o.purpose] ?? o.purpose}
                    {o.product_rpm ? ` В· ${o.product_rpm} RPM` : ''}
                    {o.purpose !== 'wallet_topup' ? <div><small>{o.product_code}</small></div> : null}
                  </td>
                  <td>${(o.price_usd_cents / 100).toFixed(2)}</td>
                  <td>
                    <strong>{rub(o.amount_minor)}</strong>
                    <div><small>РєСѓСЂСЃ {o.rub_per_usd} В· {o.provider}/{o.method}</small></div>
                  </td>
                  <td>
                    <StatusBadge value={o.payment_status} />
                  </td>
                  <td>
                    <StatusBadge value={o.revoked_at ? 'revoked' : o.credited_at ? 'credited' : o.fulfillment_status} />
                  </td>
                  <td>{formatDate(o.created_at)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => void run(() => adminApi.tgpaySync(o.order_id), 'Статус платежа обновлён')}
                    >
                      <IconRefresh size={14} /> РџСЂРѕРІРµСЂРёС‚СЊ
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
