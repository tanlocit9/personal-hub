import { purchasingPower } from './attribution.js'
import { Dialog } from './Dialog.jsx'
import { useState, useRef, useEffect } from 'react'
import { breakdown, historicBalance, plannedBalance } from './attribution.js'
import { percentage } from './goals.js'

const amount = (n) => (n == null ? '—' : n.toLocaleString('vi-VN'))
const colors = ['#1957b8', '#008474', '#ac6420']
export function HistoryBalances({ rows, values, set, rules }) {
  const [date, choose] = useState('')
  const row = rows.find((r) => r.day === date) ?? rows.at(-1)
  if (!row) return null
  const b = historicBalance(row.day, row.nav, values, rules)
  return (
    <Dialog
      title="Ghi số dư cá nhân theo phiên NAV"
      trigger="Ghi số dư theo phiên"
    >
      <div className="records">
        <p>
          Nhập số dư cuối ngày, ghi 0 nếu không có. Nhấn Lưu thay đổi để giữ
          lịch sử. Các số này chỉ dùng cho thống kê quá khứ.
        </p>
        <div className="fire-fields">
          <label>
            Ngày ghi số dư
            <select value={row.day} onChange={(e) => choose(e.target.value)}>
              {rows.map((r) => (
                <option key={r.day}>{r.day}</option>
              ))}
            </select>
          </label>
          {Object.entries({
            bank: 'Ngân hàng',
            other: 'Tài sản khác',
            debt: 'Dư nợ',
            reserve: 'Dự phòng trong ngân hàng',
          }).map(([k, title]) => {
            const key = row.day + '.' + k
            return (
              <label key={key}>
                {title} (đ)
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={values[key] ?? ''}
                  onChange={(e) => set({ ...values, [key]: e.target.value })}
                />
              </label>
            )
          })}
        </div>
        <p>
          Vốn FIRE theo quy tắc hiện tại ·{' '}
          {b.eligible == null
            ? 'Chưa đủ số dư hợp lệ'
            : amount(b.eligible) + ' đ'}
        </p>
        {b.reserveError && (
          <p role="alert">Kiểm tra dự phòng và số dư ngân hàng của phiên.</p>
        )}
      </div>
    </Dialog>
  )
}

export function Trend({ periods, goal, values, rules, select }) {
  const data = periods
    .slice()
    .reverse()
    .map((p) => ({ ...p, parts: breakdown(p, values, rules) }))
  const first = data[0]
  const initial = first.parts?.initial
  const series = data.map((p) => {
    const plan = goal.result
      ? plannedBalance(
          goal.input,
          initial,
          first.start,
          p.end,
          Number(values[first.start + '.debt'] ?? 0),
        )
      : null
    return {
      ...p,
      plan,
      observed: purchasingPower(
        p.parts?.final,
        first.start,
        p.end,
        goal.input.inflation,
      ),
      stack: [p.profit, p.parts?.cash, p.parts?.other],
    }
  })
  const container = useRef(null)
  const [size, resize] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      resize(Math.floor(entry.contentRect.width)),
    )
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [])
  const positive = Math.max(
    0,
    ...series.map((p) => p.stack.reduce((s, v) => s + Math.max(0, v ?? 0), 0)),
  )
  const negative = Math.max(
    0,
    ...series.map((p) =>
      p.stack.reduce((s, v) => s + Math.max(0, -(v ?? 0)), 0),
    ),
  )
  const scale = 126 / Math.max(1, positive + negative)
  const baseline = 16 + positive * scale
  const width = Math.max(size, series.length * 100)
  const x = (i) => ((i + 0.5) * width) / series.length
  const peak = Math.max(
    1,
    ...series.flatMap((p) => [Math.abs(p.observed ?? 0), p.plan ?? 0]),
  )
  const y = (v) => 47 - (37 * v) / peak
  const hasData = series.some((p) => p.parts)
  return (
    <details className="fold trend">
      <summary>So sánh các kỳ và nguồn đóng góp</summary>
      <p>
        {['Lãi lỗ', 'Dòng tiền ròng', 'Tài sản khác và nợ'].map((label, i) => (
          <b key={i} style={{ color: colors[i] }}>
            ■ {label}　
          </b>
        ))}
      </p>
      <p>
        Dòng tiền ròng gồm tiền nạp ròng và thay đổi số dư ngân hàng được tính
        vào FIRE. Phần còn lại gồm tài sản khác, nợ và dự phòng. Thiếu số dư hai
        đầu kỳ thì chỉ hiện lãi lỗ.
      </p>
      <div ref={container} style={{ overflowX: 'auto' }}>
        <svg
          style={{ minWidth: width }}
          viewBox={'0 0 ' + width + ' 181'}
          role="img"
          aria-label="Đóng góp từng kỳ, cột âm nằm dưới đường ngang"
        >
          <path stroke="#8594ac" d={'M0 ' + baseline + 'H' + width} />
          {series.map((p, i) => {
            let up = baseline,
              down = baseline
            return (
              <g key={p.end}>
                {p.stack.map((v, k) => {
                  if (!v) return null
                  const h = Math.abs(v) * scale
                  const top = v > 0 ? up - h : down
                  if (v > 0) up -= h
                  else down += h
                  return (
                    <rect
                      key={k}
                      x={x(i) - 19}
                      y={top}
                      width="38"
                      height={h}
                      fill={colors[k]}
                    >
                      <title>{amount(v)} đ</title>
                    </rect>
                  )
                })}
                <text textAnchor="middle" x={x(i)} y="166" fontSize="12">
                  {p.end}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
      {hasData && (
        <>
          <p>
            <b style={{ color: colors[0] }}>● Tiến độ thực tế</b>　
            <b style={{ color: colors[1] }}>● Kế hoạch</b> theo mục tiêu hiện
            tại. Mô phỏng từ vốn đầu kỳ đầu tiên với mức góp và lợi suất hiện
            tại, quy cả hai đường về sức mua đầu kỳ. Số tiền trong bảng là giá
            trị danh nghĩa.
          </p>
          <div style={{ overflowX: 'auto' }}>
            <svg
              style={{ minWidth: width }}
              viewBox={'0 0 ' + width + ' 150'}
              role="img"
              aria-label="Tiến độ FIRE thực tế và kế hoạch"
            >
              {[series.map((p) => p.observed), series.map((p) => p.plan)].map(
                (line, k) =>
                  line.map((v, i) =>
                    v == null ? null : (
                      <g key={k + '-' + i} fill={colors[k]}>
                        {line[i - 1] != null && (
                          <line
                            stroke={colors[k]}
                            strokeWidth="2"
                            x1={x(i - 1)}
                            y1={y(line[i - 1])}
                            x2={x(i)}
                            y2={y(v)}
                          />
                        )}
                        <circle cx={x(i)} cy={y(v)} r="4" />
                        <text
                          x={x(i)}
                          y={k ? 121 : 104}
                          fontSize="12"
                          textAnchor="middle"
                        >
                          {percentage(v / goal.target)}
                        </text>
                      </g>
                    ),
                  ),
              )}
              {series.map((p, i) => (
                <text
                  key={i}
                  textAnchor="middle"
                  x={x(i)}
                  y="144"
                  fontSize="12"
                >
                  {p.end}
                </text>
              ))}
            </svg>
          </div>
        </>
      )}
      <table>
        <thead>
          <tr>
            {[
              'Kỳ',
              'TWR',
              'Nạp ròng',
              'Lãi lỗ',
              'Dòng tiền',
              'Khác và nợ',
              'Δ vốn FIRE',
            ].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {series.map((p) => (
            <tr key={p.end}>
              <td data-label="Kỳ">
                <button
                  className="button secondary"
                  onClick={() => select(p.label)}
                >
                  {p.label}
                </button>
              </td>
              <td data-label="TWR">{percentage(p.twr)}</td>
              {Object.entries({
                'Nạp ròng': p.netFlow,
                'Lãi lỗ': p.profit,
                'Dòng tiền': p.parts?.cash,
                'Khác và nợ': p.parts?.other,
                'Δ vốn FIRE': p.parts?.delta,
              }).map(([key, v]) => (
                <td key={key} data-label={key}>
                  {amount(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Đơn vị đồng. Nạp ròng đã nằm trong dòng tiền. Kỳ cách quãng được ghi
        “Nhiều kỳ”.
      </p>
    </details>
  )
}
