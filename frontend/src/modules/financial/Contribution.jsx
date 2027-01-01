import { HistoryBalances, Trend } from './Trend.jsx'
import { percentage } from './goals.js'
import { useState, useMemo } from 'react'
import { breakdown, investmentPeriods, monthsImpact } from './attribution.js'
const signed = (n) =>
  n == null
    ? '—'
    : n.toLocaleString('vi-VN', {
        signDisplay: 'exceptZero',
        maximumFractionDigits: 3,
      })
export function Contribution({
  goal,
  events,
  rows,
  currentDay,
  values,
  set,
  rules,
}) {
  const [choice, select] = useState('')
  const { basis, input, result, target } = goal
  const [unit, change] = useState('all')
  const [from, start] = useState('')
  const [to, end] = useState('')
  const lower = rows.some((r) => r.day === from) ? from : rows[0]?.day
  const upper = rows.some((r) => r.day === to) ? to : rows.at(-1)?.day
  const periods = useMemo(() => {
    const selected = rows.filter((r) => r.day >= lower && r.day <= upper)
    return investmentPeriods(events, selected, target, input.rate, unit).filter(
      (p) => unit === 'all' || p.label !== 'Toàn kỳ',
    )
  }, [events, rows, target, input.rate, unit, lower, upper])
  const period = periods.find((p) => p.label === choice) ?? periods[0]
  const parts = period && breakdown(period, values, rules)
  const months =
    period && result
      ? monthsImpact(period, input, result, currentDay, basis.nav)
      : null
  return (
    <div className="scenario contribution">
      <h3>Đầu tư đóng góp bao nhiêu cho FIRE?</h3>
      {goal.useNav && basis.investment && rows.length > 0 && (
        <>
          <HistoryBalances
            rows={rows}
            values={values}
            set={set}
            rules={rules}
          />
          <div className="fire-fields">
            <label>
              Nhóm theo
              <select
                value={unit}
                onChange={(e) => {
                  change(e.target.value)
                  select('')
                }}
              >
                {Object.entries({
                  all: 'Toàn khoảng',
                  month: 'Tháng',
                  quarter: 'Quý',
                  year: 'Năm',
                }).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            {[
              [lower, start, 'Từ phiên'],
              [upper, end, 'Đến phiên'],
            ].map(([day, update, label]) => (
              <label key={label}>
                {label}
                <select
                  value={day}
                  onChange={(e) => {
                    update(e.target.value)
                    select('')
                  }}
                >
                  {rows.map((r) => (
                    <option key={r.day}>{r.day}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {rows.length > 1 && lower >= upper && (
            <p role="alert">Chọn ngày bắt đầu trước ngày kết thúc.</p>
          )}
        </>
      )}
      {!goal.useNav ? (
        <p>
          Đang dùng vốn giả định. Chọn tài sản ròng để xem đóng góp thực tế.
        </p>
      ) : !basis.investment ? (
        <p>
          Danh mục đang được loại khỏi FIRE. Lãi lỗ của danh mục không tính vào
          tiến độ.
        </p>
      ) : !period ? (
        <p>
          Chốt ít nhất hai phiên NAV, bắt đầu với số dư dương và đặt mục tiêu
          hợp lệ để so sánh.
        </p>
      ) : (
        <>
          {periods.length > 1 && (
            <label>
              Kỳ thống kê
              <select
                value={period.label}
                onChange={(e) => select(e.target.value)}
              >
                {periods.map((p) => (
                  <option key={p.label}>{p.label}</option>
                ))}
              </select>
            </label>
          )}
          <p>
            {period.start} → {period.end} · Nạp ròng {signed(period.netFlow)} đ
          </p>
          <div className="balances">
            {Object.entries({
              'NAV đầu kỳ': period.startNav.toLocaleString('vi-VN') + ' đ',
              'NAV cuối kỳ': period.endNav.toLocaleString('vi-VN') + ' đ',
              'Lợi suất TWR': percentage(period.twr),
              'Kế hoạch cùng kỳ': percentage(period.benchmark),
            }).map(([k, v]) => (
              <div key={k}>
                {k}
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <p>
            Lợi suất theo {period.span} ngày giữa hai phiên thực tế. Kỳ đầu hoặc
            cuối có thể chưa trọn kỳ.
          </p>
          {period.missing.length > 0 && (
            <p>
              Thiếu NAV ngày nạp hoặc rút để tính TWR ·{' '}
              {period.missing.join(', ')}
            </p>
          )}
          <div className="impact">
            <b>
              {signed(period.profit)} đ · {signed(period.points)} điểm phần trăm
              mục tiêu
            </b>
            <p>
              Lãi lỗ sau phí, thuế và cổ tức, đã loại tiền nạp và rút. Quy đổi
              theo mục tiêu FIRE hiện tại.
            </p>
            {period.difference !== null ? (
              <p>
                Kế hoạch {signed(period.expectedProfit)} đ · Chênh lệch{' '}
                {signed(period.difference)} đ
              </p>
            ) : (
              <p>Không tính được mức kế hoạch với các dòng tiền này.</p>
            )}
            {months !== null ? (
              <p>
                <b>
                  {months === 0
                    ? 'Cùng tháng đạt mục tiêu'
                    : (months > 0 ? 'Sớm hơn ' : 'Muộn hơn ') +
                      Math.abs(months) +
                      ' tháng'}{' '}
                  so với kế hoạch.
                </b>{' '}
                Giữ nguyên tài sản ngoài sổ, nợ và mức góp tương lai.
              </p>
            ) : (
              <p>
                Để so thời gian đạt FIRE, cần kỳ kết thúc đúng NAV hiện tại và
                cả hai dự phóng đạt đích trong thời hạn.
              </p>
            )}
            {parts && (
              <p>
                Tổng thay đổi vốn FIRE {signed(parts.delta)} đ ·{' '}
                {signed((parts.delta * 100) / target)} điểm phần trăm.
              </p>
            )}
          </div>
          <Trend
            periods={periods}
            goal={goal}
            values={values}
            rules={rules}
            select={select}
          />
        </>
      )}
    </div>
  )
}
