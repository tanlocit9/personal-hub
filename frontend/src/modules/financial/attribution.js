import { performance } from './performance.js'
import { project } from './fire.js'

// Use the current target as a common denominator across periods. No historic
// external balances are inferred from today's bank or debt balances.
export function investmentPeriods(events, rows, target, rate) {
  if (!target || rows.length < 2) return []
  const years = [
    ...new Set(rows.slice(1).map((r) => r.day.slice(0, 4))),
  ].reverse()
  const groups = years.map((year) => {
    const last = rows.findLastIndex((r) => r.day.startsWith(year))
    const start = Math.max(0, rows.findIndex((r) => r.day.startsWith(year)) - 1)
    return { label: year, marks: rows.slice(start, last + 1) }
  })
  if (years.length > 1) groups.push({ label: 'Toàn kỳ', marks: rows })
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
    const expected = stats.planned(rate)
    const difference =
      Number.isFinite(expected) && expected >= 0
        ? end.nav - Math.round(expected)
        : null
    return [
      {
        label,
        start: start.day,
        end: end.day,
        endNav: end.nav,
        netFlow,
        profit,
        points: (profit * 100) / target,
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
