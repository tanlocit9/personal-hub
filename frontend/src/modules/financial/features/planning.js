import { project } from '../fire.js'

export function budget(values) {
  const inputs = [values.salary, values.expenses, values.repayments]
  if (
    !inputs.every(
      (v) =>
        typeof v === 'string' && /^\d+$/.test(v) && Number.isSafeInteger(+v),
    )
  )
    return null
  const free = +inputs[0] - inputs[1] - inputs[2]
  return Number.isSafeInteger(free) ? free : null
}

// A contribution is hypothetical and has not yet entered the account.
export function allocationPlan(
  { rows, nav, prices, cash },
  targets,
  deposit,
  fee,
) {
  if (
    !Number.isSafeInteger(nav) ||
    nav < 0 ||
    !Number.isSafeInteger(cash) ||
    cash < 0 ||
    !Number.isSafeInteger(deposit) ||
    deposit < 0 ||
    !Number.isSafeInteger(nav + deposit) ||
    !Number.isFinite(fee) ||
    fee < 0 ||
    fee > 10
  )
    throw Error(
      'Cần NAV, tiền khả dụng và mức góp hợp lệ. Kiểm tra phí từ 0 đến 10%.',
    )
  const total = nav + deposit
  const entries = Object.entries(targets)
  const weight = entries.reduce((s, [, v]) => s + v, 0)
  if (
    !entries.length ||
    weight > 100 + 1e-8 ||
    entries.some(
      ([code, v]) =>
        !/^[A-Z][A-Z0-9]{2,9}$/.test(code) ||
        !Number.isFinite(v) ||
        v < 0 ||
        v > 100,
    )
  )
    throw Error('Nhập tỷ trọng từng mã, tổng không quá 100%.')
  let left = cash + deposit
  const keep = Math.round((total * (100 - weight)) / 100)
  const positions = entries
    .map(([symbol, target]) => {
      const value = rows.find((r) => r.symbol === symbol)?.value ?? 0
      const price = prices?.[symbol]
      return {
        symbol,
        target,
        price,
        current: nav ? (value / nav) * 100 : 0,
        gap: Math.round((total * target) / 100) - value,
      }
    })
    .sort((a, b) => b.gap - a.gap)
  for (const p of positions) {
    if (!Number.isSafeInteger(p.price) || p.price <= 0) continue
    const size = p.price * 100
    const lots = Math.max(
      0,
      Math.min(
        Math.floor(p.gap / size),
        Math.floor((left - keep) / (size * (1 + fee / 100))),
      ),
    )
    p.quantity = lots * 100
    p.cost = lots * size + Math.ceil((lots * size * fee) / 100)
    left -= p.cost
  }
  return { positions, left, keep }
}

// Seeded paths keep the same random draws when comparing assumptions.
// Independent lognormal monthly factors, annual arithmetic return and log volatility.
export function riskPaths(input, volatility, count = 500) {
  if (!Number.isFinite(volatility) || volatility < 0 || volatility > 100)
    throw Error('Nhập độ biến động từ 0 đến 100%.')
  project(input)
  let seed = 1701
  const uniform = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const sigma = volatility / 100
  const drift =
    (Math.log1p(input.rate / 100) -
      (sigma * sigma) / 2 -
      Math.log1p(input.inflation / 100)) /
    12
  const values = []
  let reached = 0,
    short = 0
  for (let i = 0; i < count; i++) {
    const returns = Array.from({ length: input.years * 12 }, () => {
      const z =
        Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform())
      return Math.exp(drift + (sigma * z) / Math.sqrt(12))
    })
    const r = project({ ...input, returns })
    if (r.eta >= 0) reached++
    if (r.shortfall) short++
    values.push(r.shortfall ? 0 : Math.round(r.balances.at(-1)))
  }
  values.sort((a, b) => a - b)
  return {
    reached: reached / count,
    short: short / count,
    median: values[Math.floor(count / 2)],
    count,
  }
}
