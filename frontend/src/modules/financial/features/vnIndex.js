// Optional comparison. Deliberately not imported by the financial dashboard.
// Require observations for exactly the same sessions as the portfolio.
export function compareVnIndex({ start, end, twr }, closes) {
  const first = closes.get(start.day)
  const last = closes.get(end.day)
  if (
    ![first, last].every((n) => Number.isFinite(n) && n > 0) ||
    end.day <= start.day ||
    !Number.isFinite(twr)
  )
    return null
  const change = last / first - 1
  return Number.isFinite(change) ? { change, spread: twr - change } : null
}
