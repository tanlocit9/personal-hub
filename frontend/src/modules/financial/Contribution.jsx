import { Help } from './Help.jsx'
import { HistoryBalances, Trend } from './Trend.jsx'
import { usePeriodFilter } from './PeriodFilter.jsx'
import { breakdown, monthsImpact } from './attribution.js'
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
  const { basis, input, result, target } = goal
  const { period, periods, controls, select } = usePeriodFilter(
    events,
    rows,
    goal,
  )
  const parts = period && breakdown(period, values, rules)
  const months =
    period && result
      ? monthsImpact(period, input, result, currentDay, basis.nav)
      : null
  return (
    <div className="scenario contribution">
      <h3>Đóng góp vào FIRE</h3>
      {goal.useNav && basis.investment && rows.length > 0 && (
        <>
          <HistoryBalances
            rows={rows}
            values={values}
            set={set}
            rules={rules}
          />
          {controls}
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
      ) : !target || !period ? (
        <p>
          <a className="shortcut" href="/financial?view=portfolio#perf">
            Chốt ít nhất hai phiên NAV
          </a>
          , bắt đầu với số dư dương và đặt mục tiêu hợp lệ để so sánh.
        </p>
      ) : (
        <>
          <p>
            {period.start} → {period.end} · Nạp ròng
            <Help term="Nạp ròng" /> {signed(period.netFlow)} đ
          </p>
          <div className="impact">
            <b>
              Đầu tư {signed(period.profit)} đ · {signed(period.points)} điểm
              phần trăm mục tiêu
              <Help term="Điểm phần trăm" />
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
