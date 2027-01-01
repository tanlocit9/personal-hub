import { capitalBreakdown } from './fireCapital.js'
export function summarize(
  events,
  { nav, cash, rows, realized, income },
  external,
) {
  const invested = events.reduce(
    (n, e) =>
      n +
      (e.kind === 'deposit' ? e.amount : e.kind === 'withdraw' ? -e.amount : 0),
    0,
  )
  const valued = events.length > 0 && nav !== null
  const missing = rows.filter((p) => p.value === null).map((p) => p.symbol)
  const holdings = valued ? nav - cash : null
  const open = valued ? holdings - rows.reduce((n, p) => n + p.cost, 0) : null
  const { netWorth } = capitalBreakdown(nav, external)
  return {
    invested,
    missing,
    holdings,
    open,
    profit: valued ? open + realized + income : null,
    netWorth,
    valued,
  }
}
