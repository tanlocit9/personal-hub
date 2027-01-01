import { Scenarios } from './Scenarios.jsx'
import { fields, duration } from './goals.js'
const fmt = (n) => Math.round(n).toLocaleString('vi-VN')

export function Fire({
  goal,
  values,
  set,
  toggle,
  nav,
  marked,
  history,
  events,
  currentDay,
  children,
  showHistory,
}) {
  const { input, useNav, result, error } = goal
  return (
    <section className="fire">
      <div className="goal-line">
        <span>
          Đã tích lũy{' '}
          <b>{goal.amount == null ? '—' : fmt(goal.amount) + ' đ'}</b>
        </span>
        <span>
          Mục tiêu <b>{goal.target ? fmt(goal.target) + ' đ' : '—'}</b>
        </span>
        <span>
          Dự kiến <b>{duration(result?.eta)}</b>
        </span>
      </div>
      <details className="fold">
        <summary>Điều chỉnh mục tiêu và mức góp</summary>
        <p>
          Giả định minh họa theo sức mua hôm nay. Loại quỹ dự phòng và vốn giao
          dịch ngắn hạn, trừ nợ một lần. Các khoản góp tăng theo lạm phát. Nhập
          số âm nếu phải rút vốn.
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
      </details>
      <details
        className="fold"
        key={showHistory ? 'open' : 'closed'}
        open={showHistory}
      >
        <summary>Hiệu suất đầu tư và lịch sử NAV</summary>
        {children}
      </details>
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
          <details className="fold">
            <summary>Biểu đồ kế hoạch và các mốc tích lũy</summary>
            <Projection data={result} input={input} />
          </details>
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
