import { useState } from 'react'
import { Scenarios } from './Scenarios.jsx'
import { project } from './fire.js'

const fields = {
  capital: ['Vốn ròng đủ điều kiện (đ)', 30000000],
  spend: ['Chi tiêu mỗi tháng (đ)', 10000000],
  withdrawal: ['Tỷ lệ rút mỗi năm (%)', 3],
  monthly: ['Góp mỗi tháng sau trả nợ (đ)', 15000000],
  rate: ['Lợi suất danh nghĩa ròng (%)', 8.15],
  inflation: ['Lạm phát năm (%)', 3],
  release: ['Góp thêm sau hết nợ (đ/tháng)', 0],
  after: ['Số tháng còn trả nợ', 0],
  years: ['Kỳ dự phóng (năm)', 30],
}
const fmt = (n) => Math.round(n).toLocaleString('vi-VN')
function duration(n) {
  if (n < 0) return 'Ngoài kỳ dự phóng'
  if (!n) return 'Đã đạt'
  return [n >= 12 && Math.floor(n / 12) + ' năm', n % 12 && (n % 12) + ' tháng']
    .filter(Boolean)
    .join(' ')
}

export function Fire({ nav, marked, history, events, currentDay }) {
  const [values, set] = useState(() =>
    Object.fromEntries(
      Object.entries(fields).map(([k, [, v]]) => [k, String(v)]),
    ),
  )
  const [useNav, toggle] = useState(false)
  const input = Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, v === '' ? NaN : Number(v)]),
  )
  if (useNav) input.capital = marked ? nav : NaN
  let result, error
  try {
    result = project(input)
  } catch (e) {
    error =
      useNav && (!marked || nav == null)
        ? 'Cần sổ có đủ giá để dùng NAV. Bỏ chọn để nhập vốn riêng.'
        : e.message
  }
  return (
    <section className="fire">
      <h2>Tự do tài chính · FIRE</h2>
      <p>
        Giả định minh họa theo sức mua hôm nay. Loại quỹ dự phòng và vốn giao
        dịch ngắn hạn, trừ nợ một lần. Các khoản góp tăng theo lạm phát. Nhập số
        âm nếu phải rút vốn.
      </p>
      <label className="use-nav">
        <input
          type="checkbox"
          checked={useNav}
          onChange={(e) => toggle(e.target.checked)}
        />{' '}
        Dùng toàn bộ NAV sổ thay vốn nhập tay khi đủ điều kiện FIRE
      </label>
      <div className="fire-fields">
        {Object.entries(fields).map(([key, [label]]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              step="any"
              disabled={useNav && key === 'capital'}
              value={
                useNav && key === 'capital'
                  ? marked
                    ? (nav ?? '')
                    : ''
                  : values[key]
              }
              onChange={(e) => set({ ...values, [key]: e.target.value })}
            />
          </label>
        ))}
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <>
          <Scenarios
            events={events}
            rows={history}
            input={input}
            base={result}
            nav={nav}
            useNav={useNav}
            currentDay={currentDay}
          />
          <Projection data={result} input={input} />
        </>
      )}
    </section>
  )
}

function Projection({ data, input }) {
  const { target, balances, shortfall, milestones, eta } = data
  const max = Math.max(target, ...balances)
  const y = (v) => 190 - (175 * v) / max
  const x = (i) => (600 * i) / (12 * input.years)
  const progress = (100 * input.capital) / target
  return (
    <>
      <div className="balances" role="status">
        {Object.entries({
          'Mục tiêu': fmt(target) + ' đ',
          'Đã tích lũy':
            progress.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) +
            '%',
          'Đủ chi tiêu': Math.floor(input.capital / input.spend) + ' tháng',
          'Lần đầu đạt': duration(eta),
        }).map(([k, v]) => (
          <div key={k}>
            {k}
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <progress
        aria-label="Tiến độ FIRE"
        max="100"
        value={Math.min(100, progress)}
      />
      <h3>Chi tiết kế hoạch cơ sở</h3>
      <p>
        Vốn dự kiến (xanh) · Mục tiêu (nét đứt) · Lợi suất thực{' '}
        {(((100 + input.rate) / (100 + input.inflation) - 1) * 100).toFixed(2)}
        %/năm
      </p>
      <svg
        viewBox="0 0 600 200"
        role="img"
        aria-label={
          'Từ ' +
          fmt(input.capital) +
          ' đến ' +
          fmt(balances.at(-1)) +
          ' đồng trong ' +
          (balances.length - 1) +
          ' tháng'
        }
      >
        <line
          x1="0"
          x2="600"
          y1={y(target)}
          y2={y(target)}
          stroke="#64748b"
          strokeWidth="2"
          strokeDasharray="7 5"
        />
        <polyline
          fill="none"
          stroke="var(--primary)"
          strokeWidth="3"
          points={balances.map((v, i) => x(i) + ',' + y(v)).join(' ')}
        />
      </svg>
      <div className="fire-axis">
        <span>Hôm nay</span>
        <span>Năm {input.years}</span>
      </div>
      {shortfall && (
        <p role="alert">
          Thiếu vốn tháng {shortfall}. Dừng dự phóng tại tháng trước đó.
        </p>
      )}
      <p>
        Số dư cuối mô phỏng <b>{fmt(balances.at(-1))} đ</b>. Kết quả giả định
        lợi suất đều, không bảo đảm ngày đạt mục tiêu.
      </p>
      <ul>
        {milestones.map((m) => (
          <li key={m.value}>
            {fmt(m.value)} đ · {duration(m.month)}
          </li>
        ))}
      </ul>
    </>
  )
}
