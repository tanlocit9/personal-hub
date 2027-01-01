import React, { useState, useEffect, useMemo } from 'react'
import { valueLedger } from './ledger.js'
import './portfolio.css'
import { Fire } from './Fire.jsx'
import { Daily } from './Daily.jsx'
import { History } from './History.jsx'
import { historyRows, quotes } from './performance.js'
import { request } from './request.js'
import { Overview } from './Overview.jsx'

const labels = {
  deposit: 'Nạp vốn',
  withdraw: 'Rút vốn',
  buy: 'Mua',
  sell: 'Bán',
  dividend: 'Cổ tức ròng đã nhận',
}
const money = (n) => (n == null ? '—' : n.toLocaleString('vi-VN'))
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  )

export function Portfolio({ page, tab, setTab }) {
  const [external, setExternal] = useState({ bank: '', other: '', debt: '' })
  const [events, setEvents] = useState([])
  const [snapshot, setSnapshot] = useState(null)
  const [kind, setKind] = useState('deposit')
  const [error, setError] = useState('')
  const [marks, setMarks] = useState([])
  const [db, setDb] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [storageError, storageFail] = useState('')
  const [reload, retry] = useState(0)
  const history = useMemo(() => {
    try {
      return { rows: historyRows(events, marks, today()) }
    } catch (e) {
      return { rows: [], invalid: e.message }
    }
  }, [events, marks])
  function loadMarks(next, book = events) {
    setMarks(next)
    const last = next.at(-1)
    setSnapshot(last && last.session >= book.at(-1)?.day ? quotes(last) : null)
    setDirty(true)
  }
  useEffect(() => {
    let active = true
    request('/history')
      .then(({ csrf, book }) => {
        if (!active) return
        valueLedger(book.events, null, today())
        historyRows(book.events, book.marks, today())
        setEvents(book.events)
        loadMarks(book.marks, book.events)
        setDirty(false)
        setDb({ csrf, revision: book.revision })
      })
      .catch((e) => {
        if (active) storageFail(e.message)
      })
    return () => {
      active = false
    }
  }, [reload])
  async function save() {
    setSaving(true)
    storageFail('')
    try {
      const revision = await request('/history', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': db.csrf,
        },
        body: JSON.stringify({ revision: db.revision, events, marks }),
      })
      setDb({ ...db, revision })
      setDirty(false)
    } catch (e) {
      storageFail(e.message)
    } finally {
      setSaving(false)
    }
  }
  const trade = kind === 'buy' || kind === 'sell'
  const { rows, nav, cash, realized, income } = valueLedger(
    events,
    snapshot,
    today(),
  )
  function update(next, prices = null) {
    try {
      valueLedger(next, prices, today())
      if (next !== events) setDirty(true)
      setEvents(next)
      setSnapshot(prices)
      setError('')
      return true
    } catch (e) {
      setError(e.message)
      return false
    }
  }
  function add(e) {
    e.preventDefault()
    const form = e.currentTarget
    const data = Object.fromEntries(new FormData(form))
    const event = {
      day: data.day,
      kind,
      amount: Number(data.amount),
      symbol: data.symbol?.trim().toUpperCase(),
      qty: Number(data.qty || 0),
      fee: Number(data.fee || 0),
    }
    if (update([...events, event])) form.elements.namedItem('amount').value = ''
  }
  async function read(e, ledger) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      const data = JSON.parse(await file.text())
      if (ledger) {
        if (
          !Array.isArray(data) ||
          data.some(
            (r) =>
              !r ||
              typeof r !== 'object' ||
              typeof r.kind !== 'string' ||
              (r.symbol !== undefined && typeof r.symbol !== 'string'),
          )
        )
          throw Error()
        if (data.length === 0) throw Error()
        if (
          !events.length ||
          window.confirm('Thay sổ và bỏ các phiên giá của sổ cũ?')
        ) {
          if (update(data)) setMarks([])
        }
      } else {
        if (!data) throw Error()
        update(events, data)
      }
    } catch {
      setError('Không đọc được tệp JSON.')
    }
  }
  if (!db)
    return page === 'mail' ? null : (
      <main className="workspace">
        {storageError ? (
          <>
            <p role="alert">{storageError}</p>
            <button
              className="button secondary"
              onClick={() => {
                storageFail('')
                retry(reload + 1)
              }}
            >
              Tải lại sổ
            </button>
          </>
        ) : (
          <p role="status">Đang đọc sổ…</p>
        )}
      </main>
    )
  return (
    <>
      {page === 'overview' && (
        <Overview
          ledger={{ rows, nav, cash, realized, income }}
          events={events}
          session={snapshot?.session}
          external={external}
          setExternal={setExternal}
        />
      )}
      <main hidden={page !== 'portfolio'} className="workspace portfolio">
        <header className="page-header">
          <div>
            <h1>Danh mục đầu tư</h1>
            <p>
              VND · Lưu sổ và các phiên đã chốt vào SQLite trên máy này. Chỉ ghi
              giao dịch đã khớp và tiền thực nhận.
            </p>
          </div>
        </header>
        <div className="balances">
          {Object.entries({
            'Tiền mặt': cash,
            'Lãi/lỗ đã chốt': realized,
            'Cổ tức': income,
            NAV: nav,
          }).map(([key, n]) => (
            <div key={key}>
              {key}
              <strong>{money(n)}</strong>
            </div>
          ))}
        </div>
        <div className="book-tools">
          <button
            className="button primary"
            disabled={!dirty || saving || !events.length || !!history.invalid}
            onClick={save}
          >
            Lưu sổ & lịch sử
          </button>
          <span role="status">
            {saving
              ? 'Đang lưu…'
              : dirty
                ? 'Có thay đổi chưa lưu'
                : db.revision
                  ? 'Đã lưu trên máy'
                  : 'Chưa lưu sổ'}
          </span>
          {snapshot && marks.at(-1)?.prices !== snapshot.prices && (
            <span>Giá tạm. Chốt NAV ở Hiệu suất trước khi lưu.</span>
          )}
        </div>
        {storageError && <p role="alert">{storageError}</p>}
        <div inert={saving}>
          <nav aria-label="Đầu tư" className="investment-tabs">
            {Object.entries({
              ledger: 'Sổ giao dịch',
              daily: 'TCBS Daily',
              perf: 'Hiệu suất',
              fire: 'FIRE',
            }).map(([key, label]) => (
              <button
                type="button"
                key={key}
                className={'button ' + (tab === key ? 'primary' : 'secondary')}
                aria-pressed={tab === key}
                onClick={() => {
                  setError('')
                  setTab(key)
                }}
              >
                {label}
              </button>
            ))}
          </nav>
          {error && <p role="alert">{error}</p>}
          {tab === 'perf' && (
            <History
              events={events}
              marks={marks}
              today={today()}
              snapshot={snapshot}
              rows={history.rows}
              invalid={history.invalid}
              onChange={loadMarks}
            />
          )}
          <div hidden={tab !== 'fire'}>
            <Fire
              events={events}
              history={history.rows}
              currentDay={snapshot?.session ?? events.at(-1)?.day}
              nav={nav}
              marked={events.length > 0}
            />
          </div>
          {page === 'portfolio' && tab === 'daily' && (
            <Daily events={events} update={update} />
          )}
          <div hidden={tab !== 'ledger'}>
            <section>
              <h2>Ghi giao dịch</h2>
              <form onSubmit={add}>
                <label>
                  Ngày
                  <input
                    type="date"
                    name="day"
                    required
                    defaultValue={today()}
                    max={today()}
                  />
                </label>
                <label>
                  Loại
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    {Object.entries(labels).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                {(trade || kind === 'dividend') && (
                  <label>
                    Mã
                    <input required name="symbol" maxLength={10} />
                  </label>
                )}
                {trade && (
                  <label>
                    Số CP
                    <input
                      type="number"
                      required
                      name="qty"
                      min="100"
                      step="100"
                    />
                  </label>
                )}
                <label>
                  {trade ? 'Giá/CP' : 'Số tiền'}
                  <input type="number" required min="1" name="amount" />
                </label>
                {trade && (
                  <label>
                    Tổng phí và thuế
                    <input
                      type="number"
                      name="fee"
                      required
                      min="0"
                      defaultValue="0"
                    />
                  </label>
                )}
                <button className="button primary">Ghi sổ</button>
              </form>
            </section>
            <section>
              <h2>Vị thế · {snapshot?.session ?? 'Chưa nạp giá'}</h2>
              <p>Thiếu giá sẽ ẩn NAV. Nạp lại tệp giá sau khi sửa sổ.</p>
              {!rows.length ? (
                <p>Chưa có vị thế mở.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Mã</th>
                      <th>CP</th>
                      <th>Giá vốn/CP</th>
                      <th>Giá trị (VND)</th>
                      <th>Lãi/lỗ mở</th>
                      <th>% NAV</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => (
                      <tr key={p.symbol}>
                        <td data-label="Mã">{p.symbol}</td>
                        <td data-label="CP">{p.qty}</td>
                        <td data-label="Giá vốn/CP">
                          {money(Math.round(p.cost / p.qty))}
                        </td>
                        <td data-label="Giá trị (VND)">{money(p.value)}</td>
                        <td data-label="Lãi/lỗ mở">
                          {p.value === null ? '—' : money(p.value - p.cost)}
                        </td>
                        <td data-label="% NAV">
                          {nav
                            ? ((100 * p.value) / nav).toLocaleString('vi-VN', {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <label>
                Nạp giá Omni (.json)
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => read(e, false)}
                />
              </label>
            </section>
            <section>
              <h2>Sổ giao dịch ({events.length})</h2>
              <div className="ledger-actions">
                <a
                  className="button secondary"
                  download="portfolio.json"
                  href={
                    'data:application/json;charset=utf-8,' +
                    encodeURIComponent(JSON.stringify(events))
                  }
                >
                  Tải sổ riêng tư
                </a>
                <label>
                  Mở sổ (.json)
                  <input
                    type="file"
                    accept=".json"
                    onChange={(e) => read(e, true)}
                  />
                </label>
                <button
                  className="button secondary"
                  disabled={!events.length}
                  onClick={() => {
                    const id = events.at(-1)?.messageId
                    if (!id) update(events.slice(0, -1))
                    else if (
                      window.confirm('Hoàn tác toàn bộ báo cáo TCBS cuối cùng?')
                    )
                      update(events.filter((r) => r.messageId !== id))
                  }}
                >
                  {events.at(-1)?.messageId
                    ? 'Hoàn tác báo cáo cuối'
                    : 'Hoàn tác dòng cuối'}
                </button>
              </div>
              <ol>
                {events.map((r, i) => (
                  <li key={i}>
                    {r.day} · {r.source === 'tcbs' ? 'TCBS · ' : ''}
                    {labels[r.kind]} {r.symbol}{' '}
                    {['buy', 'sell'].includes(r.kind)
                      ? r.qty +
                        ' × ' +
                        money(r.amount) +
                        ' · phí/thuế ' +
                        money(r.fee)
                      : money(r.amount)}
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </div>
      </main>
    </>
  )
}
