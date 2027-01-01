import React, { useState } from 'react'
import { valueLedger } from './ledger.js'
import './portfolio.css'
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
export function Portfolio() {
  const [events, setEvents] = useState([])
  const [snapshot, setSnapshot] = useState(null)
  const [kind, setKind] = useState('deposit')
  const [error, setError] = useState('')
  const trade = kind === 'buy' || kind === 'sell'
  const { rows, nav, cash, realized, income } = valueLedger(
    events,
    snapshot,
    today(),
  )
  function update(next, prices = null) {
    try {
      valueLedger(next, prices, today())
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
        if (!events.length || window.confirm('Thay toàn bộ sổ hiện tại?'))
          update(data)
      } else {
        if (!data) throw Error()
        update(events, data)
      }
    } catch {
      setError('Không đọc được tệp JSON.')
    }
  }
  return (
    <main className="workspace portfolio">
      <header className="page-header">
        <div>
          <h1>Danh mục đầu tư</h1>
          <p>
            VND · Sổ tạm trong bộ nhớ. Tải sổ trước khi rời trang. Chỉ ghi giao
            dịch đã khớp và tiền thực nhận.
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
            <select value={kind} onChange={(e) => setKind(e.target.value)}>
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
              <input type="number" required name="qty" min="100" step="100" />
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
      {error && <p role="alert">{error}</p>}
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
          <input type="file" accept=".json" onChange={(e) => read(e, false)} />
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
            <input type="file" accept=".json" onChange={(e) => read(e, true)} />
          </label>
          <button
            className="button secondary"
            disabled={!events.length}
            onClick={() => update(events.slice(0, -1))}
          >
            Hoàn tác dòng cuối
          </button>
        </div>
        <ol>
          {events.map((r, i) => (
            <li key={i}>
              {r.day} · {labels[r.kind]} {r.symbol}{' '}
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
    </main>
  )
}
