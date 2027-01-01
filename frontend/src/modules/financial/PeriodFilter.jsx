import { useMemo, useState } from 'react'
import { investmentPeriods } from './attribution.js'
export function usePeriodFilter(events, rows, { target, input: { rate } }) {
  const [unit, group] = useState('all')
  const [choice, choose] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const lower = rows.some((r) => r.day === from) ? from : rows[0]?.day
  const upper = rows.some((r) => r.day === to) ? to : rows.at(-1)?.day
  const bounds = useMemo(
    () => rows.filter((r) => r.day >= lower && r.day <= upper),
    [rows, lower, upper],
  )
  const periods = useMemo(
    () =>
      investmentPeriods(events, bounds, target || 1, rate, unit).filter(
        (p) => unit === 'all' || p.label !== 'Toàn kỳ',
      ),
    [bounds, events, target, rate, unit],
  )
  const period = periods.find((p) => p.label === choice) ?? periods[0]
  const selected = period
    ? bounds.filter((r) => r.day >= period.start && r.day <= period.end)
    : bounds

  const controls = rows.length > 1 && (
    <details className="fold range-picker">
      <summary>Chọn thời gian · {period?.label ?? 'Tùy chỉnh'}</summary>{' '}
      {rows.length > 1 && (
        <div className="fire-fields">
          <label>
            Nhóm theo
            <select
              value={unit}
              onChange={(e) => {
                group(e.target.value)
                choose('')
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
            [lower, setFrom, 'Từ phiên'],
            [upper, setTo, 'Đến phiên'],
          ].map(([day, update, label]) => (
            <label key={label}>
              {label}
              <select
                value={day}
                onChange={(e) => {
                  update(e.target.value)
                  choose('')
                }}
              >
                {rows.map((r) => (
                  <option key={r.day}>{r.day}</option>
                ))}
              </select>
            </label>
          ))}
          {periods.length > 1 && (
            <label>
              Kỳ xem
              <select
                value={period.label}
                onChange={(e) => choose(e.target.value)}
              >
                {periods.map((p) => (
                  <option key={p.label}>{p.label}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      {rows.length > 1 && lower >= upper && (
        <p role="alert">Chọn ngày bắt đầu trước ngày kết thúc.</p>
      )}
    </details>
  )
  return { period, periods, selected, controls, select: choose }
}
