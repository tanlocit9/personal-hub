import { importClose, mergeCloses } from './reconcile.js'
import { Help } from './Help.jsx'
import { Dialog } from './Dialog.jsx'
import { usePeriodFilter } from './PeriodFilter.jsx'
import { useState } from 'react'
import { performance } from './performance.js'
import './performance.css'

const pct = (n) =>
  n == null
    ? '—'
    : n.toLocaleString('vi-VN', { style: 'percent', maximumFractionDigits: 2 })
const fmt = (n) => n.toLocaleString('vi-VN')
export function Metrics({ result }) {
  if (!result) return <p>Cần ít nhất hai ngày chốt NAV.</p>
  const { start, end, twr, annual, xirr, missing, span } = result
  return (
    <>
      <p>
        {start.day} → {end.day} · {span} ngày
      </p>
      <div className="balances return-metrics">
        {Object.entries({
          'XIRR / năm': xirr,
          'TWR cả kỳ': twr,
          'TWR / năm': annual,
        })
          .filter(([, n]) => Number.isFinite(n))
          .map(([label, n]) => (
            <div key={label}>
              {label}
              <Help term={label} />
              <strong>{pct(n)}</strong>
            </div>
          ))}
      </div>
      <p className="caption">
        XIRR tính theo thời điểm góp vốn. TWR loại tác động nạp và rút cuối
        ngày.
      </p>
      {start.nav === 0 && (
        <p>Vốn đầu kỳ bằng 0. Vẫn tính nạp ròng và lãi lỗ, chưa có TWR.</p>
      )}
      {missing.length > 0 && (
        <p role="alert">
          Thiếu NAV ngày nạp/rút để tính TWR từ {missing.slice(0, 5).join(', ')}
          {missing.length > 5 ? '…' : ''}
        </p>
      )}
      {span < 365 && (xirr != null || annual != null) && (
        <p className="caption">
          Chưa đủ 365 ngày. Lợi suất quy năm có thể biến động mạnh.
        </p>
      )}
    </>
  )
}
export function History({
  goal,
  marks,
  events,
  snapshot,
  today,
  rows,
  invalid,
  onChange,
}) {
  const [day, setDay] = useState('')
  const [error, setError] = useState('')
  const { period, selected, controls } = usePeriodFilter(events, rows, goal)
  const active = rows.length === marks.length
  const start = selected.at(-1)?.day ?? ''
  const result = performance(events, selected)
  const max = Math.max(1, ...selected.map((r) => r.nav))
  const span = Math.max(1, Date.parse(start) - Date.parse(selected[0]?.day))
  function apply(incoming) {
    const sorted = mergeCloses(events, marks, incoming, today, (msg) =>
      window.confirm(msg),
    )
    if (sorted) onChange(sorted)
    setError('')
  }
  async function upload(e) {
    const files = Array.from(e.target.files)
    e.target.value = ''
    try {
      const additions = []
      for (const file of files) {
        const data = JSON.parse(await file.text())
        const mark = importClose(data, today, null, (msg) =>
          window.confirm(msg),
        )
        if (additions.some((m) => m.session === mark.session))
          throw Error('Ngày bị trùng trong đợt nạp.')
        additions.push(mark)
      }
      if (additions.length) apply(additions)
    } catch (e) {
      setError(e.message)
    }
  }
  const session = snapshot?.session || day || today
  return (
    <section className="nav-history">
      <h2>Hiệu suất đầu tư</h2>
      <Dialog title="Chốt NAV và quản lý giá" trigger="Chốt NAV và nạp giá">
        <p>
          Chốt NAV từ sổ và giá đã nạp, hoặc bổ sung các phiên cũ bằng tệp giá
          Omni. Mỗi phiên dùng giao dịch đến hết ngày đó.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            try {
              apply([
                {
                  session,
                  prices: snapshot?.prices ?? {},
                },
              ])
            } catch (e) {
              setError(e.message)
            }
          }}
        >
          <label>
            Ngày chốt
            <input
              type="date"
              required
              max={today}
              value={session}
              disabled={!!snapshot}
              onChange={(e) => setDay(e.target.value)}
            />
          </label>
          <button className="button primary" disabled={!events.length}>
            Chốt NAV
          </button>
        </form>
        <label>
          Nạp giá lịch sử (.json)
          <input multiple type="file" accept=".json" onChange={upload} />
        </label>
        {error && <p role="alert">{error}</p>}
        {invalid && (
          <p role="alert">{invalid} Sửa giá hoặc bỏ phiên không hợp lệ.</p>
        )}
        <h3>Phiên đã chốt</h3>
        <div className="close-list">
          {marks
            .map((m, i) => (
              <div key={m.session}>
                <span>
                  {m.session} · {active ? fmt(rows[i].nav) + ' đ' : '—'}
                  {m.evidence && (
                    <details>
                      <summary>{m.evidence.source}</summary>
                      {m.evidence.fetchedAt} {m.evidence.sourceUnit}
                      {Object.entries(m.evidence.dataVersions ?? {}).map(
                        ([code, v]) => (
                          <div key={code}>
                            {code} · {v}
                          </div>
                        ),
                      )}
                    </details>
                  )}
                </span>
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => {
                    if (
                      window.confirm('Bỏ phiên ' + m.session + ' khỏi lịch sử?')
                    )
                      onChange(marks.filter((item) => item !== m))
                  }}
                >
                  Bỏ
                </button>
              </div>
            ))
            .reverse()}
        </div>
      </Dialog>
      {invalid && <p role="alert">{invalid}</p>}
      {active && (
        <>
          {controls}
          <Metrics result={result} />
          {period && (
            <div className="scenario">
              <div className="impact">
                Nạp ròng {fmt(period.netFlow)} đ · Lãi lỗ {fmt(period.profit)} đ
                {period.benchmark != null &&
                  ' · Kế hoạch ' + pct(period.benchmark)}
                {period.points != null &&
                  goal.useNav &&
                  goal.basis.investment && (
                    <>
                      {' '}
                      · Đóng góp{' '}
                      {period.points.toLocaleString('vi-VN', {
                        maximumFractionDigits: 3,
                      })}{' '}
                      điểm phần trăm{' '}
                      <a className="shortcut" href="/financial?view=fire">
                        mục tiêu FIRE →
                      </a>
                    </>
                  )}
              </div>
            </div>
          )}
          {selected.length > 1 && (
            <>
              <h3>NAV theo ngày chốt (đã gồm nạp, rút)</h3>
              <svg
                viewBox="0 0 600 165"
                role="img"
                aria-label={
                  'NAV từ ' +
                  fmt(selected[0].nav) +
                  ' đến ' +
                  fmt(selected.at(-1).nav) +
                  ' đồng'
                }
              >
                <polyline
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="3"
                  points={selected
                    .map(
                      (r) =>
                        ((Date.parse(r.day) - Date.parse(selected[0].day)) *
                          600) /
                          span +
                        ',' +
                        (155 - (145 * r.nav) / max),
                    )
                    .join(' ')}
                />
              </svg>
              <div className="fire-axis">
                <span>{fmt(selected[0].nav)} đ</span>
                <span>{fmt(selected.at(-1).nav)} đ</span>
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}
