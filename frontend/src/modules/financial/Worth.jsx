import { useState } from 'react'
import { historicBalance } from './attribution.js'
import { percentage } from './goals.js'

export function Worth({ rows, values, current }) {
  const [months, choose] = useState(0)
  const data = rows
    .map((r) => ({
      day: r.day,
      value: historicBalance(r.day, r.nav, values, {}).netWorth,
    }))
    .filter((r) => r.value != null)
  const last = data.at(-1)
  const month = (d) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7))
  const prior =
    last && data.findLast((r) => month(last.day) - month(r.day) === 1)
  const delta = prior ? last.value - prior.value : null
  const cutoff = new Date(last?.day)
  const day = cutoff.getUTCDate()
  cutoff.setUTCDate(1)
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months + 1, 0)
  cutoff.setUTCDate(Math.min(day, cutoff.getUTCDate()))
  const series = data.filter(
    (r) => !months || Date.parse(r.day) >= cutoff.getTime(),
  )
  const min = Math.min(...series.map((r) => r.value)),
    max = Math.max(...series.map((r) => r.value))
  const first = series[0]
  const money = (n) => n.toLocaleString('vi-VN') + ' đ'
  return (
    <section className="panel worth">
      <div className="worth-head">
        <h2>Biến động tài sản ròng</h2>
        {data.length >= 2 && (
          <div>
            {[
              [1, '1T'],
              [3, '3T'],
              [12, '1N'],
              [0, 'Tất cả'],
            ].map(([key, label]) => (
              <button
                key={key}
                aria-pressed={key === months}
                onClick={() => choose(key)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {last && current != null && last.value !== current && (
        <p>
          Biểu đồ dùng số dư đã ghi theo phiên. Số dư hiện tại khác phiên cuối{' '}
          {last.day}.
        </p>
      )}
      {prior && (
        <p>
          So với {prior.day} ·{' '}
          <b>
            {delta > 0 ? '+' : ''}
            {money(delta)}{' '}
            {prior.value > 0 && '(' + percentage(delta / prior.value) + ')'}
          </b>{' '}
          đến {last.day}
        </p>
      )}
      {series.length < 2 ? (
        <p>
          {data.length < 2
            ? 'Cần hai phiên có số dư cá nhân. '
            : 'Chưa đủ hai phiên trong khoảng này. '}
          <a href="/financial?view=fire">Ghi số dư trong FIRE →</a>
        </p>
      ) : (
        <>
          <svg
            viewBox="0 0 600 105"
            role="img"
            aria-label={
              'Tài sản ròng từ ' +
              money(first.value) +
              ' đến ' +
              money(last.value)
            }
          >
            <polyline
              stroke="#186bc2"
              fill="none"
              strokeWidth="3"
              points={series
                .map((r) =>
                  [
                    6 +
                      (588 * (Date.parse(r.day) - Date.parse(first.day))) /
                        (Date.parse(last.day) - Date.parse(first.day)),
                    max === min
                      ? 52
                      : 95 - (85 * (r.value - min)) / (max - min),
                  ].join(','),
                )
                .join(' ')}
            />
          </svg>
          <div className="worth-head">
            {[first, last].map((r) => (
              <span key={r.day}>
                {r.day}
                <b>{money(r.value)}</b>
              </span>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
