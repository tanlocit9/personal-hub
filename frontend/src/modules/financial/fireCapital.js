// Stored as strings in financial.goals. The reserve is a subset of bank
// balances, never a second asset or a second deduction.
export const allocationDefaults = {
  includeMarket: 'yes',
  includeBank: 'yes',
  includeOther: 'no',
  reserve: '0',
}
const amount = (v) =>
  typeof v === 'string' && /^\d+$/.test(v) && Number.isSafeInteger(Number(v))
    ? Number(v)
    : null
export function capitalBreakdown(nav, external, policy = {}) {
  const rules = { ...allocationDefaults, ...policy }
  const bank = amount(external.bank),
    other = amount(external.other),
    debt = amount(external.debt)
  const investment = rules.includeMarket === 'yes'
  const includeBank = rules.includeBank === 'yes'
  const reserve = includeBank ? amount(rules.reserve) : 0
  const ready =
    Number.isSafeInteger(nav) &&
    nav >= 0 &&
    [bank, other, debt].every(Number.isSafeInteger)
  const net = ready ? nav + bank + other - debt : null
  const netWorth = Number.isSafeInteger(net) ? net : null
  const reserveError =
    includeBank && (reserve === null || (bank !== null && reserve > bank))
  const excluded =
    (investment ? 0 : nav) +
    (includeBank ? 0 : bank) +
    (rules.includeOther === 'yes' ? 0 : other)
  // Only selected assets and mandatory liabilities gate FIRE. Net worth
  // still requires the complete balance sheet.
  const included = [
    investment ? nav : 0,
    includeBank ? bank : 0,
    rules.includeOther === 'yes' ? other : 0,
  ]
  const total =
    !reserveError &&
    debt != null &&
    included.every((v) => Number.isSafeInteger(v) && v >= 0)
      ? included.reduce((sum, v) => sum + v, 0) - debt - reserve
      : null
  const eligible = Number.isSafeInteger(total) ? total : null
  return {
    netWorth,
    eligible,
    investment,
    excluded: ready ? excluded : null,
    reserve,
    reserveError,
    nav,
    bank,
    other,
    debt,
  }
}
