import { Budget, Risk } from './Planning.jsx'
import { Help } from './Help.jsx'
import { Dialog } from './Dialog.jsx'
import { Forecast } from './Forecast.jsx'
import { Contribution } from './Contribution.jsx'
import { Scenarios } from './Scenarios.jsx'
import { fields, duration, percentage } from './goals.js'
const fmt = (n) => Math.round(n).toLocaleString('vi-VN')

export function Fire({
  goal,
  values,
  set,
  toggle,
  rules,
  setRules,
  nav,
  history,
  events,
  currentDay,
}) {
  const { input, useNav, result, error } = goal
  return (
    <section className="fire">
      <div className="goal-line">
        <span>
          Đã tích lũy · {percentage(goal.progress)}{' '}
          <b>{goal.amount == null ? '—' : fmt(goal.amount) + ' đ'}</b>
        </span>
        <span>
          Mục tiêu <b>{goal.target ? fmt(goal.target) + ' đ' : '—'}</b>
        </span>
        <span>
          Dự kiến <b>{duration(result?.eta)}</b>
        </span>
      </div>
      <Dialog title="Thiết lập FIRE">
        <details className="fold" open>
          <summary>Từ tài sản ròng đến vốn FIRE</summary>
          <p>
            Chọn các khoản dành cho FIRE. Nợ luôn được trừ một lần khi tính tài
            sản ròng.
          </p>
          {Object.entries({
            includeMarket: ['Danh mục đầu tư', goal.basis.nav],
            includeBank: ['Ngân hàng và tiết kiệm', goal.basis.bank],
            includeOther: ['Tài sản khác', goal.basis.other],
          }).map(([key, [title, amount]]) => (
            <label className="use-nav" key={key}>
              <input
                type="checkbox"
                checked={rules[key] === 'yes'}
                onChange={(e) =>
                  setRules({ ...rules, [key]: e.target.checked ? 'yes' : 'no' })
                }
              />
              {title} · {amount == null ? 'Chưa có số dư' : fmt(amount) + ' đ'}
            </label>
          ))}
          {rules.includeBank === 'yes' && (
            <label>
              Quỹ dự phòng nằm trong tiền ngân hàng (đ)
              <input
                type="number"
                min="0"
                step="1"
                value={rules.reserve}
                onChange={(e) =>
                  setRules({ ...rules, reserve: e.target.value })
                }
              />
            </label>
          )}
          {goal.basis.reserveError && (
            <p role="alert">Nhập số nguyên từ 0 đến số dư ngân hàng.</p>
          )}
          <div className="balances">
            {Object.entries({
              'Tài sản ròng': goal.basis.netWorth,
              'Tài sản loại ra': goal.basis.excluded,
              'Dự phòng trừ thêm': goal.basis.reserve,
              'Vốn FIRE': goal.basis.eligible,
            }).map(([label, value]) => (
              <div key={label}>
                {label}
                <strong>{value == null ? '—' : fmt(value) + ' đ'}</strong>
              </div>
            ))}
          </div>
          <a href="/financial">Cập nhật số dư và nợ ở Tổng quan</a>
        </details>
        <details className="fold">
          <summary>Điều chỉnh mục tiêu và mức góp</summary>
          <p>
            Giả định minh họa theo sức mua hôm nay. Loại quỹ dự phòng và vốn
            giao dịch ngắn hạn, trừ nợ một lần. Các khoản góp tăng theo lạm
            phát. Nhập số âm nếu phải rút vốn. Với dư nợ thực, mô hình trả gốc
            đều mỗi tháng, lãi trên dư nợ giảm dần. Mức góp đã trừ cả gốc và
            lãi. Nhập lãi vay để xem chi phí, điền 0 nếu không tính lãi.
          </p>
          <label className="use-nav">
            <input
              type="checkbox"
              checked={useNav}
              onChange={(e) => toggle(e.target.checked)}
            />{' '}
            Dùng tài sản ròng đủ điều kiện. Bỏ chọn để mô phỏng vốn riêng.
          </label>
          <div className="fire-fields">
            {Object.entries(fields).map(([key, [label]]) => (
              <div key={key}>
                <label htmlFor={'fire-' + key}>{label}</label>
                <Help
                  term={
                    {
                      rate: 'Lợi suất danh nghĩa',
                      inflation: 'Lạm phát',
                      withdrawal: 'Tỷ lệ rút',
                      capital: 'Vốn FIRE',
                    }[key]
                  }
                />
                <input
                  type="number"
                  step="any"
                  id={'fire-' + key}
                  disabled={useNav && key === 'capital'}
                  value={
                    useNav && key === 'capital'
                      ? (goal.basis.eligible ?? '')
                      : values[key]
                  }
                  onChange={(e) => set({ ...values, [key]: e.target.value })}
                />
              </div>
            ))}
          </div>
        </details>
      </Dialog>
      <a className="shortcut" href="/financial?view=portfolio#perf">
        Hiệu suất đầu tư →
      </a>
      <Budget values={values} set={set} />
      <Contribution
        values={values}
        set={set}
        rules={rules}
        goal={goal}
        events={events}
        rows={history}
        currentDay={currentDay}
      />
      {error ? (
        <p role="alert">{error}</p>
      ) : (
        <>
          <Forecast goal={goal} />
          <Risk input={input} />
          <Scenarios
            events={events}
            rows={history}
            input={input}
            base={result}
            nav={nav}
            measured={useNav && goal.basis.investment}
            manual={!useNav}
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
