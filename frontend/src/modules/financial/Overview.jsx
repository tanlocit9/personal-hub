import { useState } from 'react'
import { summarize } from './overview.js'
import './overview.css'
const money = (n) => (n == null ? '—' : n.toLocaleString('vi-VN') + ' đ')
const percentage = (n) =>
  n.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + '%'
const palette = [
  '#285fc6',
  '#108078',
  '#8861bf',
  '#b45e22',
  '#5386b3',
  '#657086',
]
export function Overview({ events, ledger, session, external, setExternal }) {
  const [editing, edit] = useState(null)
  const { cash, rows, nav, realized, income } = ledger
  const { valued, missing, invested, holdings, open, profit, netWorth } =
    summarize(events, ledger, external)
  const parts = [...rows, { symbol: 'Tiền mặt', value: cash }].sort(
    (a, b) => b.value - a.value,
  )
  const hasBook = events.length > 0
  const status = !hasBook
    ? 'Chưa mở sổ giao dịch'
    : missing.length
      ? 'Thiếu giá ' + missing.join(', ')
      : rows.length
        ? 'Giá đóng cửa ngày ' + session
        : 'Sổ chỉ có tiền mặt'
  return (
    <main className="workspace overview">
      <header className="page-header">
        <div>
          <h1>Tổng quan tài chính</h1>
          <p>{status}</p>
        </div>
        <a href="/financial?view=portfolio" className="button secondary">
          {hasBook ? 'Xem danh mục' : 'Mở sổ hoặc nạp vốn'}
        </a>
      </header>
      <div className="summary-grid">
        <section className="nav-card">
          <h2>NAV đầu tư</h2>
          <strong>{money(valued ? nav : null)}</strong>
          <p>
            {!hasBook
              ? 'Mở sổ JSON hoặc ghi khoản nạp đầu tiên để xem NAV.'
              : missing.length
                ? 'Nạp đủ giá trong Danh mục để tính NAV và lãi lỗ.'
                : 'Tiền trong sổ và giá trị thị trường của cổ phiếu.'}
          </p>
          <dl>
            <div>
              <dt>Tiền mặt</dt>
              <dd>{money(hasBook ? cash : null)}</dd>
            </div>
            <div>
              <dt>Cổ phiếu</dt>
              <dd>{money(holdings)}</dd>
            </div>
          </dl>
        </section>
        <section className="panel">
          <h2>Kết quả đầu tư</h2>
          <dl>
            {Object.entries({
              'Vốn nạp ròng': invested,
              'Lãi lỗ đã chốt': realized,
              'Lãi lỗ đang giữ': open,
              'Cổ tức đã nhận': income,
              'Tổng lãi lỗ': profit,
            }).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{money(hasBook ? value : null)}</dd>
              </div>
            ))}
          </dl>
        </section>
        <section className="panel">
          <h2>Phân bổ NAV</h2>
          {valued && nav > 0 ? (
            <>
              <div className="allocation" aria-hidden="true">
                {parts.map((p, i) => (
                  <span
                    key={p.symbol}
                    style={{
                      width: (p.value / nav) * 100 + '%',
                      background: palette[i % palette.length],
                    }}
                  />
                ))}
              </div>
              <ul>
                {parts.map((p, i) => (
                  <li key={p.symbol}>
                    <i style={{ background: palette[i % palette.length] }} />
                    <b>{p.symbol}</b>
                    <span>{money(p.value)}</span>
                    <span>{percentage((100 * p.value) / nav)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>Biểu đồ sẽ hiện khi NAV có đủ giá và lớn hơn 0.</p>
          )}
          <p className="caption">
            Theo ngày khớp lệnh. Tiền mặt có thể gồm tiền bán chờ về.
          </p>
        </section>
        <section className="panel">
          <h2>Tài sản ròng cá nhân</h2>
          <strong aria-live="polite">{money(netWorth)}</strong>
          <p>
            NAV cộng tài sản ngoài sổ, trừ dư nợ. Nhập số dư cùng ngày, điền 0
            nếu không có.
          </p>
          {Object.entries({
            bank: 'Tiền ngân hàng và tiết kiệm',
            other: 'Tài sản khác ngoài sổ',
            debt: 'Nợ thẻ và khoản vay còn lại',
          }).map(([k, label]) => (
            <label key={k}>
              {label} (đ)
              <input
                type={editing === k ? 'number' : 'text'}
                onFocus={() => edit(k)}
                onBlur={() => edit(null)}
                inputMode="numeric"
                min="0"
                step="1"
                placeholder="Chưa nhập"
                value={
                  editing === k || external[k] === ''
                    ? external[k]
                    : Number(external[k]).toLocaleString('vi-VN')
                }
                onChange={(e) =>
                  setExternal({ ...external, [k]: e.target.value })
                }
              />
            </label>
          ))}
          {Object.values(external).some(
            (v) => v !== '' && (!Number.isSafeInteger(+v) || +v < 0),
          ) && <p role="alert">Nhập số nguyên không âm.</p>}
          <p className="caption">
            Số dư nhập tay chỉ giữ trong phiên. Kiểm tra{' '}
            <a href="/financial">sao kê thẻ</a> trước khi điền dư nợ.
          </p>
        </section>
      </div>
      <footer><a href="/financial?view=portfolio#perf">Lịch sử NAV và hiệu suất</a>
        <span>Lưu sổ và lịch sử trong Danh mục trước khi rời trang.</span>
        <a href="/financial?view=portfolio#fire">Xem mục tiêu FIRE →</a>
      </footer>
    </main>
  )
}
