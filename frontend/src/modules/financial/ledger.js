const positive = (n) => Number.isSafeInteger(n) && n > 0
const ticker = (s) => typeof s === 'string' && /^[A-Z][A-Z0-9]{2,9}$/.test(s)
function date(s) {
  return (
    typeof s === 'string' &&
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s)
  )
}
export function valueLedger(events, snapshot, today) {
  let cash = 0,
    realized = 0,
    income = 0,
    latest = ''
  const positions = new Map()
  for (const { kind, day, symbol, qty, amount, fee, source } of events) {
    if (!date(day) || day < latest || day > today)
      throw Error('Nhập theo thứ tự ngày, đến hôm nay.')
    latest = day
    if (!positive(amount)) throw Error('Số tiền phải là số nguyên dương.')
    if (kind === 'deposit') cash += amount
    else if (kind === 'withdraw') cash -= amount
    else if (kind === 'dividend') {
      if (!ticker(symbol)) throw Error('Kiểm tra mã.')
      income += amount
      cash += amount
    } else {
      if (
        !['buy', 'sell'].includes(kind) ||
        !ticker(symbol) ||
        !positive(qty) ||
        (source !== 'tcbs' && qty % 100) ||
        !Number.isSafeInteger(fee) ||
        fee < 0 ||
        !positive(qty * amount + fee)
      )
        throw Error('Kiểm tra mã, lô 100, giá và phí.')
      const p = positions.get(symbol) ?? { qty: 0, cost: 0, symbol }
      if (kind === 'buy') {
        p.qty += qty
        p.cost += qty * amount + fee
        cash -= qty * amount + fee
      } else {
        if (qty > p.qty) throw Error('Không đủ cổ phiếu.')
        const basis =
          qty === p.qty ? p.cost : Math.round(p.cost * (qty / p.qty))
        realized += qty * amount - fee - basis
        cash += qty * amount - fee
        p.cost -= basis
        p.qty -= qty
      }
      if (p.qty) positions.set(symbol, p)
      else positions.delete(symbol)
    }
    if (cash < 0 || !Number.isSafeInteger(cash))
      throw Error('Không đủ tiền hoặc số tiền quá lớn.')
  }
  if (snapshot !== null) {
    const { format, prices, session } = snapshot
    if (
      format !== 'omni-close-v1' ||
      !date(session) ||
      session < latest ||
      session > today ||
      !prices ||
      typeof prices !== 'object' ||
      Array.isArray(prices) ||
      !Object.keys(prices).length ||
      Object.entries(prices).some(([s, v]) => !ticker(s) || !positive(v))
    )
      throw Error('Tệp giá không hợp lệ hoặc cũ hơn sổ giao dịch.')
  }
  const rows = Array.from(positions.values(), (p) => ({
    ...p,
    value: snapshot?.prices[p.symbol]
      ? snapshot.prices[p.symbol] * p.qty
      : null,
  }))
  const nav = rows.reduce(
    (sum, p) => (sum === null || p.value === null ? null : sum + p.value),
    cash,
  )
  if (nav !== null && !Number.isSafeInteger(nav))
    throw Error('Giá trị quá lớn.')
  return { rows, nav, cash, realized, income }
}
