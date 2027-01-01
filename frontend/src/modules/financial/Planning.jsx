import { useState } from 'react'
import { budget, allocationPlan, riskPaths } from './features/planning.js'
import { percentage } from './goals.js'
import { Help } from './Help.jsx'
const fmt = (n) =>
  n == null ? '—' : Math.round(n).toLocaleString('vi-VN') + ' đ'

function Assumptions({ values, set, labels }) {
  return (
    <div className="fire-fields">
      {Object.entries(labels).map(([key, label]) => (
        <label key={key}>
          {label}
          <input
            type="number"
            min="0"
            step="any"
            value={values[key] ?? ''}
            onChange={(e) => set({ ...values, [key]: e.target.value })}
          />
        </label>
      ))}
    </div>
  )
}

export function Budget({ values, set }) {
  const free = budget(values)
  return (
    <details className="fold">
      <summary>
        Lương và ngân sách tháng {free != null && '· Còn ' + fmt(free)}
      </summary>
      <p>
        Dùng để lập kế hoạch. Tiền thực nhận đã nằm trong số dư ngân hàng. Nhập
        0 cho khoản không phát sinh.
      </p>
      <Assumptions
        values={values}
        set={set}
        labels={{
          salary: 'Lương thực nhận (đ)',
          expenses: 'Chi tiêu ngoài trả nợ (đ)',
          repayments: 'Gốc và lãi vay tháng này (đ)',
        }}
      />
      {free != null && (
        <p>
          Khả năng góp {fmt(free)}{' '}
          {values.monthly !== '' &&
            '· Chênh với kế hoạch ' + fmt(free - Number(values.monthly))}
        </p>
      )}
      <button
        className="button secondary"
        disabled={free == null}
        onClick={() => set({ ...values, monthly: String(free) })}
      >
        Dùng làm mức góp FIRE {free < 0 ? '(rút vốn)' : ''}
      </button>
    </details>
  )
}

export function AllocationPlan({ values, set, ...book }) {
  const symbols = [
    ...new Set([
      ...book.rows.map((r) => r.symbol),
      ...Object.keys(book.prices ?? {}),
      ...Object.keys(values)
        .filter((k) => k.startsWith('weight.') && values[k] !== '')
        .map((k) => k.slice(7)),
    ]),
  ]
  const targets = Object.fromEntries(
    symbols
      .filter((s) => values['weight.' + s])
      .map((s) => [s, Number(values['weight.' + s])]),
  )
  let plan, error
  if (values.depositPlan && values.feePlan && Object.keys(targets).length) {
    try {
      plan = allocationPlan(
        book,
        targets,
        Number(values.depositPlan),
        Number(values.feePlan),
      )
    } catch (e) {
      error = e.message
    }
  }
  return (
    <details className="fold">
      <summary>DCA và cân bằng danh mục</summary>
      <Help term="DCA" />
      <p>
        Tính thử theo giá đã chốt. Nhập tỷ trọng cho các mã muốn mua. Phần còn
        lại dành cho tiền mặt. Ưu tiên mã thiếu nhiều tiền nhất, mua lô 100 và
        giữ lại tiền chưa đủ lô. Không tự ghi giao dịch.
      </p>
      <Assumptions
        values={values}
        set={set}
        labels={{
          depositPlan: 'Tiền mới dự kiến nạp (đ)',
          feePlan: 'Phí mua (%)',
          ...Object.fromEntries(
            symbols.map((s) => ['weight.' + s, s + ' mục tiêu (%)']),
          ),
        }}
      />
      {!symbols.length && <p>Nạp tệp giá Omni chứa các mã muốn theo dõi.</p>}
      {error && <p role="alert">{error}</p>}
      {plan && (
        <>
          <p>
            Tiền còn lại {fmt(plan.left)} · Mục tiêu tiền mặt {fmt(plan.keep)}
          </p>
          {plan.positions.map((p) => (
            <p key={p.symbol}>
              <strong>
                {p.symbol} · {percentage(p.current / 100)} →{' '}
                {percentage(p.target / 100)}
              </strong>{' '}
              · {p.gap >= 0 ? 'Thiếu ' : 'Vượt '}
              {fmt(Math.abs(p.gap))} ·{' '}
              {p.quantity == null
                ? 'Thiếu giá'
                : p.quantity + ' CP · ' + fmt(p.cost)}
            </p>
          ))}
        </>
      )}
    </details>
  )
}

export function Risk({ input }) {
  const [volatility, change] = useState('')
  const [output, set] = useState(null)
  const key = JSON.stringify([input, volatility])
  return (
    <details className="fold">
      <summary>Rủi ro đạt FIRE theo giả định</summary>
      <p>
        Mô phỏng 500 đường lợi suất tháng độc lập cho toàn bộ tài sản đủ điều
        kiện, dùng phân phối lognormal với mức sinh lời trung bình đã đặt. Đo
        khả năng chạm mục tiêu trong {input.years} năm. Chưa mô phỏng chi tiêu
        sau nghỉ hưu.
      </p>
      <label>
        Độ biến động lợi suất log mỗi năm (%)
        <input
          type="number"
          min="0"
          max="100"
          step="any"
          value={volatility}
          onChange={(e) => change(e.target.value)}
        />
      </label>
      <button
        className="button secondary"
        disabled={!volatility}
        onClick={() => {
          try {
            set({ key, ...riskPaths(input, +volatility) })
          } catch (e) {
            set({ key, error: e.message })
          }
        }}
      >
        Chạy mô phỏng
      </button>
      {output?.key === key &&
        (output.error ? (
          <p role="alert">{output.error}</p>
        ) : (
          <p role="status">
            Đạt ít nhất một lần {percentage(output.reached)} · Thiếu tiền khi
            rút {percentage(output.short)} · Trung vị vốn cuối kỳ{' '}
            {fmt(output.median)}. Kịch bản cạn tiền được ghi nhận ở mức 0. Kết
            quả phụ thuộc giả định của bạn.
          </p>
        ))}
    </details>
  )
}
