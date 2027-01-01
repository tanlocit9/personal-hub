import { useState } from 'react'
import { investmentPeriods, monthsImpact } from './attribution.js'
const signed = (n) =>
  n == null
    ? '—'
    : n.toLocaleString('vi-VN', {
        signDisplay: 'exceptZero',
        maximumFractionDigits: 3,
      })
export function Contribution({ goal, events, rows, currentDay }) {
  const [choice, select] = useState('')
  const { basis, input, result, target } = goal
  const periods = investmentPeriods(events, rows, target, input.rate)
  const period = periods.find((p) => p.label === choice) ?? periods[0]
  const months =
    period && result
      ? monthsImpact(period, input, result, currentDay, basis.nav)
      : null
  return (
    <div className="scenario contribution">
      <h3>Đầu tư đóng góp bao nhiêu cho FIRE?</h3>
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
          </div>
        </>
      )}
    </div>
  )
}
