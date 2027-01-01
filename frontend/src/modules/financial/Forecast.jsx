import { Help } from './Help.jsx'
import { useState } from 'react'
import { forecastAt } from './attribution.js'
import { percentage } from './goals.js'
const money = (x) => x.toLocaleString('vi-VN') + ' đ'

export function Forecast({ goal }) {
  const [term, setTerm] = useState('12')
  const { input, result } = goal
  const n = Number(term)
  const f = forecastAt(input, result, n)
  if (!result) return null
  return (
    <details className="fold outlook">
      <summary>
        Dự báo FIRE{' '}
        {f
          ? 'sau ' + n + ' tháng · ' + percentage(f.progress)
          : 'theo thời hạn'}
      </summary>
      <label>
        Số tháng kể từ hiện tại
        <input
          type="number"
          min="1"
          max={input.years * 12}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      <div className="book-tools">
        {[3, 6, 12, 24, 60, 120]
          .filter((m) => m <= input.years * 12)
          .map((m) => (
            <button
              key={m}
              className="button secondary"
              onClick={() => setTerm(String(m))}
            >
              {m} tháng
            </button>
          ))}
      </div>
      {f ? (
        <>
          <div className="balances">
            {Object.entries({
              'Vốn FIRE': money(f.balance),
              'Góp ròng': money(f.saved),
              ...(input.debt
                ? {
                    'Gốc đã trả': money(f.principal),
                    'Lãi đã trả': money(f.interest),
                    'Dư nợ còn lại': money(f.outstanding),
                    'Giảm nợ do lạm phát': money(f.debtDiscount),
                  }
                : {}),
              'Tăng trưởng thực': money(f.growth),
              'Tiến độ': percentage(f.progress),
            }).map(([k, v]) => (
              <div key={k}>
                {k}
                <Help term={k} />
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <p>
            Còn thiếu {money(Math.max(0, Math.ceil(result.target) - f.balance))}{' '}
            theo sức mua hôm nay. Lợi suất kế hoạch{' '}
            {percentage(input.rate / 100)}/năm, lạm phát{' '}
            {percentage(input.inflation / 100)}/năm. Góp cuối tháng. Dự báo này
            độc lập với kỳ lịch sử đang xem.
          </p>
        </>
      ) : (
        <p role="alert">
          {result.shortfall && n >= result.shortfall
            ? 'Thiếu vốn từ tháng ' + result.shortfall
            : 'Chọn số tháng nguyên từ 1 đến ' + input.years * 12 + '.'}
        </p>
      )}
    </details>
  )
}
