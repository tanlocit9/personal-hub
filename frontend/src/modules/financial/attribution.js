import { performance } from './performance.js'
import { capitalBreakdown } from './fireCapital.js'
import { project } from './fire.js'

// Use the current target as a common denominator across periods. No historic
// external balances are inferred from today's bank or debt balances.
export function investmentPeriods(events, rows, target, rate, unit = 'year') {
  if (rows.length < 2) return []
  const groups = splitPeriods(rows, unit)
  if (unit === 'year' && groups.length > 1)
    groups.push({ label: 'Toàn kỳ', marks: rows })
  return groups.flatMap(({ label, marks }) => {
    const stats = performance(events, marks)
    if (!stats) return []
    const { start, end } = stats
    const netFlow = events.reduce(
      (sum, e) =>
        e.day > start.day && e.day <= end.day
          ? sum +
            (e.kind === 'deposit'
              ? e.amount
              : e.kind === 'withdraw'
                ? -e.amount
                : 0)
          : sum,
      0,
    )
    const profit = end.nav - start.nav - netFlow
    const expected =
      Number.isFinite(rate) && rate > -100 && rate <= 100
        ? stats.planned(rate)
        : null
    const difference =
      Number.isFinite(expected) && expected >= 0
        ? end.nav - Math.round(expected)
        : null
    return [
      {
        label,
        startNav: start.nav,
        twr: stats.twr,
        missing: stats.missing,
        benchmark:
          Number.isFinite(rate) && rate > -100 && rate <= 100
            ? Math.expm1((Math.log1p(rate / 100) * stats.span) / 365)
            : null,
        span: stats.span,
        start: start.day,
        end: end.day,
        endNav: end.nav,
        netFlow,
        profit,
        points:
          Number.isFinite(target) && target > 0
            ? (profit * 100) / target
            : null,
        difference,
        expectedProfit: difference === null ? null : profit - difference,
      },
    ]
  })
}

export function monthsImpact(period, input, base, currentDay, nav) {
  if (
    !period ||
    period.end !== currentDay ||
    period.endNav !== nav ||
    period.difference == null ||
    base.eta < 0
  )
    return null
  // Hold all non-market balances and future savings constant.
  const capital = input.capital - period.difference
  if (capital < 0) return null
  try {
    const expected = project({ ...input, capital })
    return expected.eta < 0 ? null : expected.eta - base.eta
  } catch {
    return null
  }
}

// A gap is one observed interval, never a return attributed to the last month.
function splitPeriods(rows, unit) {
  if (unit === 'all') return [{ label: 'Toàn kỳ', marks: rows }]
  const width = { month: 1, quarter: 3, year: 12 }[unit]
  const bucket = (day) =>
    Math.floor(
      (Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1) / width,
    )
  const groups = []
  for (let i = 1; i < rows.length;) {
    const day = rows[i].day
    let j = i + 1
    while (j < rows.length && bucket(rows[j].day) === bucket(day)) j++
    const year = day.slice(0, 4)
    const label =
      bucket(day) - bucket(rows[i - 1].day) > 1
        ? 'Nhiều kỳ · ' + day
        : unit === 'year'
          ? year
          : unit === 'quarter'
            ? 'Q' + ((bucket(day) % 4) + 1) + '/' + year
            : day.slice(0, 7)
    groups.push({ label, marks: rows.slice(i - 1, j) })
    i = j
  }
  return groups.reverse()
}

export function historicBalance(day, nav, values, rules) {
  const fields = Object.fromEntries(
    ['bank', 'other', 'debt', 'reserve'].map((k) => [
      k,
      values[day + '.' + k] ?? '',
    ]),
  )
  return capitalBreakdown(nav, fields, { ...rules, reserve: fields.reserve })
}

export function breakdown(p, values, rules) {
  const start = historicBalance(p.start, p.startNav, values, rules)
  const end = historicBalance(p.end, p.endNav, values, rules)
  if (start.eligible == null || end.eligible == null) return null
  const cash =
    p.netFlow + (rules.includeBank === 'yes' ? end.bank - start.bank : 0)
  const delta = end.eligible - start.eligible
  return {
    cash,
    other: delta - p.profit - cash,
    delta,
    initial: start.eligible,
    final: end.eligible,
  }
}

export function forecastAt(input, result, months) {
  if (
    !result ||
    !Number.isInteger(months) ||
    months < 1 ||
    months >= result.balances.length
  )
    return null
  const balance = Math.round(result.balances[months])
  const saved =
    input.monthly * months + input.release * Math.max(0, months - input.after)
  const reduction = input.debt ? input.debt - result.liabilities[months] : 0
  return {
    balance,
    saved,
    ...(input.debt
      ? {
          principal: Math.round(result.principal[months]),
          interest: Math.round(result.interest[months]),
          outstanding: Math.round(result.liabilities[months]),
          debtDiscount: Math.round(reduction - result.principal[months]),
        }
      : {}),
    growth: balance - input.capital - saved - Math.round(reduction),
    progress: balance / result.target,
  }
}

// Compare plan and observed wealth in the purchasing power of the first close.
export function purchasingPower(amount, start, end, inflation) {
  if (amount == null || !Number.isFinite(inflation) || inflation < 0)
    return null
  const value =
    amount /
    (1 + inflation / 100) **
      ((Date.parse(end) - Date.parse(start)) / 31536000000)
  return Number.isSafeInteger(Math.round(value)) ? Math.round(value) : null
}
export function plannedBalance(input, initial, start, end, initialDebt = 0) {
  if (initial == null || initial < 0 || start > end) return null
  const first = new Date(start),
    last = new Date(end)
  let months =
    (last.getUTCFullYear() - first.getUTCFullYear()) * 12 +
    last.getUTCMonth() -
    first.getUTCMonth()
  const anniversary = (m) => {
    const date = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + m + 1, 0),
    )
    date.setUTCDate(Math.min(first.getUTCDate(), date.getUTCDate()))
    return date
  }
  if (anniversary(months) > last) months--
  if (months < 0 || months > 960) return null
  try {
    const result = project({
      ...input,
      capital: initial,
      debt: initialDebt,
      years: Math.max(1, Math.ceil(months / 12)),
    })
    const days = (last - anniversary(months)) / 86400000
    const debt = result.liabilities[months]
    const assets = result.balances[months] + debt
    const value =
      (assets * (1 + input.rate / 100) ** (days / 365) - debt) /
      (1 + input.inflation / 100) ** (days / 365)
    return Number.isSafeInteger(Math.round(value)) ? Math.round(value) : null
  } catch {
    return null
  }
}
