import { useState } from 'react'
import { performance } from './performance.js'
import { project } from './fire.js'

const pct = (n) =>
  (n * 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + '%'
const cash = (n) => Math.round(n).toLocaleString('vi-VN') + ' đ'
function gap(base, scenario) {
  if (base < 0 || scenario < 0) return 'Chưa thể so số tháng'
  if (base === scenario) return 'Cùng tháng đạt'
  return (
    (base > scenario ? 'Sớm hơn ' : 'Muộn hơn ') +
    Math.abs(base - scenario) +
    ' tháng'
  )
}
function simulate(input) {
  try {
    return project(input)
  } catch {
    return null
  }
}

export function Scenarios({
  events,
  rows,
  input,
  base,
  useNav,
  nav,
  currentDay,
}) {
  const stats = performance(events, rows)
  const [metric, choose] = useState('twr')
  const [shock, drop] = useState('30')
  const [recovery, months] = useState('24')
  const rate = metric === 'twr' ? stats?.annual : stats?.xirr
  const [allowShort, setAllowShort] = useState(false)
  const enough = stats && (stats.span >= 365 || allowShort)
  const real =
    enough && rate != null ? simulate({ ...input, rate: rate * 100 }) : null
  const stress =
    shock !== '' && recovery !== ''
      ? simulate({ ...input, shock: Number(shock), recovery: Number(recovery) })
      : null
  const scenarios = [
    {
      label: 'Kế hoạch',
      color: '#1e52b5',
      result: base,
      note: pct(input.rate / 100) + ' mỗi năm',
    },
    {
      label: 'Theo hiệu suất',
      color: '#087962',
      result: real,
      note: !enough
        ? 'Cần ít nhất 365 ngày đã chốt'
        : !real
          ? 'Thiếu lợi suất hợp lệ trong phạm vi mô phỏng'
          : pct(rate) + ' mỗi năm',
    },
    {
      label: 'Thị trường giảm',
      color: '#a94b12',
      result: stress,
      note: stress
        ? 'Giảm ' + shock + '%, hồi trong ' + recovery + ' tháng'
        : 'Kiểm tra mức giảm và thời gian hồi',
    },
  ]
  const max = Math.max(
    base.target,
    ...scenarios.flatMap((s) => s.result?.balances ?? []),
  )
  const y = (n) => 190 - (175 * n) / max
  const last = rows.at(-1)
  const year = last?.day.slice(0, 4)
  const prior = rows.findLastIndex((r) => r.day.slice(0, 4) < year)
  const period = performance(events, rows.slice(Math.max(0, prior)))
  const expected = period?.planned(input.rate)
  const alternative =
    useNav &&
    period &&
    currentDay === last.day &&
    nav === last.nav &&
    Number.isFinite(expected) &&
    expected >= 0
      ? simulate({ ...input, capital: Math.round(expected) })
      : null
  return (
    <div className="scenario">
      <h3>Tác động đến ngày đạt FIRE</h3>
      {alternative ? (
        <div className="impact">
          <b>{gap(alternative.eta, base.eta)} so với kế hoạch</b>
          <p>
            Từ {period.start.day} đến {last.day}, NAV thực tế {cash(nav)}, NAV
            theo kế hoạch {cash(expected)}. Giữ nguyên các lần nạp, rút và giả
            định tương lai.
          </p>
        </div>
      ) : (
        <p>
          Để đo tác động, chọn dùng NAV, chốt ít nhất hai phiên và dùng đúng giá
          phiên cuối. Kỳ đo bắt đầu ở phiên cuối năm trước nếu có, hoặc phiên
          đầu đã chốt.
        </p>
      )}
      <details className="fold">
        <summary>So sánh ba kịch bản FIRE</summary>{' '}
        {stats && stats.span < 365 && (
          <label className="use-nav">
            <input
              type="checkbox"
              checked={allowShort}
              onChange={(e) => setAllowShort(e.target.checked)}
            />
            Thử mô phỏng bằng lợi suất quy năm từ kỳ ngắn
          </label>
        )}
        <p>
          Cùng vốn và mức góp. Kịch bản hiệu suất giả định lợi suất quá khứ tiếp
          diễn. Kịch bản giảm giá áp dụng cú giảm ngay đầu kỳ, hồi về mức giá
          danh nghĩa ban đầu rồi trở lại lợi suất kế hoạch.
        </p>
        <div className="fire-fields">
          <label>
            Lợi suất dùng mô phỏng
            <select value={metric} onChange={(e) => choose(e.target.value)}>
              <option value="twr">TWR quy năm</option>
              <option value="xirr">XIRR</option>
            </select>
          </label>
          <label>
            Mức giảm (%)
            <input
              type="number"
              min="0"
              max="99.99"
              step="any"
              value={shock}
              onChange={(e) => drop(e.target.value)}
            />
          </label>
          <label>
            Hồi phục (tháng)
            <input
              type="number"
              min="1"
              max="960"
              value={recovery}
              onChange={(e) => months(e.target.value)}
            />
          </label>
        </div>
        <div className="compare-list">
          {scenarios.map(({ label, note, color, result }) => (
            <article key={label} style={{ borderTopColor: color }}>
              <b style={{ color }}>{label}</b>
              <p>{note}</p>
              {result && (
                <>
                  <strong>
                    {result.eta < 0 ? 'Chưa đạt' : result.eta + ' tháng'}
                  </strong>
                  {result !== base && <p>{gap(base.eta, result.eta)}</p>}
                  {result.shortfall && (
                    <p>Thiếu vốn tháng {result.shortfall}</p>
                  )}
                </>
              )}
            </article>
          ))}
        </div>
        {stress && stress.eta >= 0 && stress.eta < base.eta && (
          <p className="caption">
            Kịch bản giảm đạt sớm hơn vì các khoản góp sau cú giảm cùng hưởng
            nhịp phục hồi giả định. Thị trường thực tế có thể hồi chậm hơn hoặc
            tiếp tục giảm.
          </p>
        )}
        <svg
          viewBox="0 0 600 200"
          role="img"
          aria-label="So sánh tài sản theo sức mua hiện tại, đường đứt là mục tiêu FIRE"
        >
          <line
            x1="0"
            x2="600"
            y1={y(base.target)}
            y2={y(base.target)}
            stroke="#64748b"
            strokeWidth="2"
            strokeDasharray="7 5"
          />
          {scenarios.map(
            ({ result, color, label }) =>
              result && (
                <polyline
                  key={label}
                  points={result.balances
                    .map((v, m) => (600 * m) / (input.years * 12) + ',' + y(v))
                    .join(' ')}
                  stroke={color}
                  strokeWidth="3"
                  fill="none"
                />
              ),
          )}
        </svg>
        <div className="fire-axis">
          <span>Hôm nay</span>
          <span>Năm {input.years}</span>
        </div>
        <p className="caption">
          Nét đứt là mục tiêu FIRE. Chênh lệch trong bảng phản ánh giả định
          tương lai, tách riêng phần hiệu quả đã đạt.
        </p>
      </details>{' '}
    </div>
  )
}
