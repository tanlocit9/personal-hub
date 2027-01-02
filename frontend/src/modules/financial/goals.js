import { project } from './fire.js'

export const fields = {
  capital: ['Vốn ròng đủ điều kiện (đ)', ''],
  spend: ['Chi tiêu mỗi tháng (đ)', 10000000],
  withdrawal: ['Tỷ lệ rút mỗi năm (%)', 3],
  monthly: ['Góp mỗi tháng sau trả nợ (đ)', 15000000],
  rate: ['Lợi suất danh nghĩa ròng (%)', 8.15],
  inflation: ['Lạm phát năm (%)', 3],
  release: ['Góp thêm sau hết nợ (đ/tháng)', 0],
  debtRate: ['Lãi vay danh nghĩa (%/năm)', 0],
  after: ['Số tháng còn trả nợ', 0],
  years: ['Kỳ dự phóng (năm)', 30],
}
export const defaults = () =>
  Object.fromEntries(Object.entries(fields).map(([k, [, n]]) => [k, String(n)]))
export function goalState(values, useNav, nav, debt = 0) {
  const input = Object.fromEntries(
    Object.keys(fields).map((k) => [
      k,
      values[k] === '' ? NaN : Number(values[k]),
    ]),
  )
  if (useNav) {
    input.capital = nav
    input.debt = debt ?? 0
  }
  const { spend, withdrawal, capital } = input
  const target =
    Number.isSafeInteger(spend) &&
    spend > 0 &&
    withdrawal >= 0.1 &&
    withdrawal <= 100
      ? (spend * 1200) / withdrawal
      : null
  const amount =
    Number.isSafeInteger(capital) && (useNav || capital >= 0) ? capital : null
  const summary = {
    input,
    useNav,
    target,
    amount,
    progress: target && amount != null ? amount / target : null,
    remaining:
      target && amount != null ? Math.max(0, Math.ceil(target) - amount) : null,
  }
  if (amount !== null && amount < 0)
    return {
      ...summary,
      error:
        'Tài sản FIRE đang âm. Chưa dự phóng khi nợ vượt tài sản đủ điều kiện.',
    }
  try {
    return { ...summary, result: project(input) }
  } catch (e) {
    return {
      ...summary,
      error:
        amount === null
          ? useNav
            ? 'Bổ sung số dư và nợ trong Tài sản ròng, kiểm tra giá và quỹ dự phòng.'
            : 'Nhập vốn FIRE đủ điều kiện.'
          : e.message,
    }
  }
}
export function duration(n) {
  if (n == null) return 'Chưa đủ dữ liệu'
  if (n < 0) return 'Ngoài kỳ dự phóng'
  if (n === 0) return 'Đã đạt'
  return [n >= 12 && Math.floor(n / 12) + ' năm', n % 12 && (n % 12) + ' tháng']
    .filter(Boolean)
    .join(' ')
}

export function percentage(ratio) {
  return ratio == null
    ? '—'
    : ratio.toLocaleString('vi-VN', {
        style: 'percent',
        maximumFractionDigits: 2,
      })
}
