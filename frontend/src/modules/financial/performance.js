import { valueLedger } from './ledger.js'

const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000
export const quotes = (mark) =>
  mark && Object.keys(mark.prices).length
    ? { format: 'omni-close-v1', session: mark.session, prices: mark.prices }
    : null

export function historyRows(events, marks, today) {
  return marks.map((mark) => {
    const day = mark.session
    const prefix = events.filter((e) => e.day <= day)
    if (
      !prefix.length ||
      !/^\d{4}-\d\d-\d\d$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day ||
      day > today
    )
      throw Error('Kiểm tra phiên chốt và ngày bắt đầu sổ.')
    const { nav } = valueLedger(prefix, quotes(mark), today)
    if (nav == null)
      throw Error('Thiếu giá cổ phiếu đang giữ ngày ' + day + '.')
    return { day, nav, index: mark.index }
  })
}

// End-of-day cash flows. Reject IRR solutions that require an interim loan.
function future(start, flows, day, logRate) {
  let value = start.nav,
    previous = start.day
  for (const [date, amount] of flows) {
    value = value * Math.exp((logRate * days(previous, date)) / 365) + amount
    if (value < -0.0001) return -Infinity
    value = Math.max(0, value)
    previous = date
  }
  return value * Math.exp((logRate * days(previous, day)) / 365)
}
function xirr(start, flows, end) {
  let lo = -16,
    hi = 16
  const difference = (r) => future(start, flows, end.day, r) - end.nav
  if (difference(lo) >= 0 || difference(hi) <= 0) return null
  for (let i = 0; i < 90; i++) {
    const mid = (lo + hi) / 2
    if (difference(mid) < 0) lo = mid
    else hi = mid
  }
  if (Math.abs(difference(hi)) > Math.max(0.001, end.nav * 1e-9)) return null
  return Math.expm1(hi)
}

export function performance(events, rows) {
  if (rows.length < 2 || !rows[0].nav) return null
  const start = rows[0],
    end = rows.at(-1),
    span = days(start.day, end.day)
  if (!(span > 0)) return null
  const byDay = new Map()
  for (const e of events) {
    if (
      e.day <= start.day ||
      e.day > end.day ||
      !['deposit', 'withdraw'].includes(e.kind)
    )
      continue
    byDay.set(
      e.day,
      (byDay.get(e.day) ?? 0) + (e.kind === 'deposit' ? e.amount : -e.amount),
    )
  }
  const flows = [...byDay].filter(([, amount]) => amount !== 0)
  const dates = new Set(rows.map((r) => r.day))
  const missing = flows.filter(([day]) => !dates.has(day)).map(([day]) => day)
  let factor = 1
  for (let i = 1; i < rows.length; i++) {
    const before = rows[i].nav - (byDay.get(rows[i].day) ?? 0)
    if (before < 0 || rows[i - 1].nav === 0) {
      factor = NaN
      break
    }
    factor *= before / rows[i - 1].nav
  }
  const twr = missing.length || !Number.isFinite(factor) ? null : factor - 1
  const annual =
    twr === null ? null : Math.expm1((Math.log1p(twr) * 365) / span)
  const index =
    start.index > 0 && end.index > 0 ? end.index / start.index - 1 : null
  return {
    start,
    end,
    span,
    missing,
    twr,
    annual: Number.isFinite(annual) ? annual : null,
    index,
    xirr: xirr(start, flows, end),
    planned: (rate) => future(start, flows, end.day, Math.log1p(rate / 100)),
  }
}
