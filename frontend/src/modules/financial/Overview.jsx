import { Help } from './Help.jsx'
import { Dialog } from './Dialog.jsx'
import { Worth } from './Worth.jsx'
import { useState } from 'react'
import { summarize } from './overview.js'
import './overview.css'
import { duration, percentage } from './goals.js'
const money = (n) => (n == null ? '—' : n.toLocaleString('vi-VN') + ' đ')
const palette = [
  '#285fc6',
  '#108078',
  '#8861bf',
  '#b45e22',
  '#5386b3',
  '#657086',
]
export function Overview({
  goal,
  history,
  values,
  events,
  ledger,
  session,
  external,
  setExternal,
}) {
  const [editing, edit] = useState(null)
  const { rows, nav } = ledger
  const { valued, missing, netWorth } = summarize(events, ledger, external)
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
      <header className="home-title">
        <h1>Tổng quan tài chính</h1>
        <p>{status}</p>
        {values.balanceDay && (
          <small>Số dư ngoài sổ cập nhật {values.balanceDay}</small>
        )}
        {session && values.balanceDay && session !== values.balanceDay && (
          <p role="status">
            Ngày giá và ngày cập nhật số dư khác nhau. Kiểm tra trước khi so
            sánh.
          </p>
        )}
      </header>
      <div className="headline-grid">
        <Dialog
          title="Tài sản và nợ"
          buttonClass="panel wealth"
          trigger={
            <>
              <span>Tài sản ròng cá nhân</span>
              <strong>{money(netWorth)}</strong>
              <small>
                {netWorth == null ? 'Bổ sung số dư và nợ' : 'Xem tài sản và nợ'}{' '}
                ›
              </small>
            </>
          }
        >
          <div className="outside">
            <p>
              NAV cộng tài sản ngoài sổ, trừ dư nợ. Khi chưa có giao dịch, phần
              đầu tư tính bằng 0. Nhập số dư cùng ngày, điền 0 nếu không có.
            </p>
            {Object.entries({
              bank: 'Tiền ngân hàng và tiết kiệm',
              other: 'Tài sản khác ngoài sổ',
              debt: 'Nợ thẻ và khoản vay còn lại',
            }).map(([k, label]) => (
              <label key={k}>
                {label} (đ)
                <input
                  type="text"
                  onFocus={(e) => {
                    const field = e.currentTarget
                    edit(k)
                    requestAnimationFrame(() => {
                      if (document.activeElement === field) field.select()
                    })
                  }}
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
                    /^\d*$/.test(e.target.value) &&
                    setExternal({ ...external, [k]: e.target.value })
                  }
                />
              </label>
            ))}
            {Object.values(external).some(
              (v) => v !== '' && (!Number.isSafeInteger(+v) || +v < 0),
            ) && <p role="alert">Nhập số nguyên không âm.</p>}
            <p className="caption">
              Chọn chuyển nội bộ khi ghi giao dịch để cập nhật đồng thời số dư
              ngân hàng. Không cộng lại tiền lương đã vào ngân hàng. Kiểm tra{' '}
              <a href="/financial?view=mail">sao kê thẻ</a> trước khi điền dư
              nợ.
            </p>
          </div>
        </Dialog>
        <div className="panel investment">
          <span>
            <a className="card-link" href="/financial?view=portfolio">
              NAV đầu tư
            </a>
            <Help term="NAV" />
          </span>
          <strong>{money(valued ? nav : null)}</strong>
          <small>{hasBook ? 'Xem danh mục' : 'Mở sổ hoặc nạp vốn'} ›</small>
        </div>
      </div>
      <div className="quick-totals">
        {Object.entries({
          'Ngân hàng': goal.basis.bank,
          'Tài sản khác': goal.basis.other,
          'Dư nợ': goal.basis.debt,
        }).map(([name, value]) => (
          <div key={name}>
            {name}
            <b>{money(value)}</b>
          </div>
        ))}
      </div>
      <div className="fire-card">
        <div className="fire-title">
          <h2>
            <a className="card-link" href="/financial?view=fire">
              Mục tiêu FIRE
            </a>
            <Help term="FIRE" />
          </h2>
          <span>Xem chi tiết →</span>
        </div>
        <div className="fire-amount">
          <div>
            <span>Đã tích lũy</span>
            <strong>{money(goal.amount)}</strong>
          </div>
          <b>{percentage(goal.progress)}</b>
        </div>
        <div className="track" aria-hidden="true">
          <div
            style={{
              width: Math.max(0, Math.min(goal.progress ?? 0, 1)) * 100 + '%',
            }}
          />
        </div>
        <div className="fire-values">
          <div>
            Mục tiêu<strong>{money(goal.target)}</strong>
          </div>
          <div>
            Còn thiếu<strong>{money(goal.remaining)}</strong>
          </div>
          <div>
            Thời gian dự kiến<strong>{duration(goal.result?.eta)}</strong>
          </div>
        </div>
        <p>
          {goal.error ??
            (goal.useNav
              ? 'Theo tài sản ròng đủ điều kiện'
              : 'Vốn mô phỏng riêng')}
          {goal.result && ' · Góp ' + money(goal.input.monthly) + '/tháng'}
        </p>
      </div>
      <Worth current={netWorth} rows={history} values={values} />
    </main>
  )
}
export function Allocation({ ledger, events, external }) {
  const { cash, rows, nav, realized, income } = ledger
  const { valued, invested, holdings, open, profit } = summarize(
    events,
    ledger,
    external,
  )
  const parts = [...rows, { symbol: 'Tiền mặt', value: cash }].sort(
    (a, b) => b.value - a.value,
  )
  const hasBook = events.length > 0
  return (
    <div className="overview">
      {' '}
      <details className="panel breakdown">
        <summary>
          Tiền mặt và cổ phiếu{' '}
          <span>
            {money(hasBook ? cash : null)} · {money(holdings)}
          </span>
        </summary>
        <div className="summary-grid">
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
                      <span>{percentage(p.value / nav)}</span>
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
        </div>
      </details>
    </div>
  )
}
