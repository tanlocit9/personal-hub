// All balances use today's purchasing power. Contributions are made at month end.
export function project({
  debt = 0,
  debtRate = 0,
  returns,
  shock = 0,
  recovery = 24,
  marketShare = 1,
  marketRate,
  capital,
  spend,
  withdrawal,
  monthly,
  rate,
  inflation,
  years,
  release,
  after,
}) {
  if (debt > 0 && after === 0)
    throw Error('Nhập số tháng trả nợ còn lại để dự báo FIRE.')
  if (
    !Number.isSafeInteger(debt) ||
    debt < 0 ||
    !Number.isSafeInteger(capital + debt) ||
    !Number.isFinite(debtRate) ||
    debtRate < 0 ||
    debtRate > 100 ||
    ![
      capital,
      spend,
      withdrawal,
      monthly,
      rate,
      inflation,
      years,
      release,
      after,
    ].every(Number.isFinite) ||
    ![capital, spend, monthly, release, after, years].every(
      Number.isSafeInteger,
    ) ||
    !Number.isFinite(marketShare) ||
    marketShare < 0 ||
    marketShare > 1 ||
    (marketRate !== undefined &&
      (!Number.isFinite(marketRate) ||
        marketRate <= -100 ||
        marketRate > 100)) ||
    !Number.isFinite(shock) ||
    shock < 0 ||
    shock >= 100 ||
    !Number.isSafeInteger(recovery) ||
    recovery < 1 ||
    recovery > 960 ||
    capital < 0 ||
    spend <= 0 ||
    withdrawal < 0.1 ||
    withdrawal > 100 ||
    rate <= -100 ||
    rate > 100 ||
    inflation < 0 ||
    inflation > 100 ||
    years < 1 ||
    years > 80 ||
    release < 0 ||
    after < 0 ||
    after > 960
  )
    throw Error('Kiểm tra số tiền, tỷ lệ và thời gian dự phóng.')
  const target = (spend * 1200) / withdrawal
  const factor = ((100 + rate) / (100 + inflation)) ** (1 / 12)
  const recoveryFactor =
    (1 - shock / 100) ** (-1 / recovery) / (1 + inflation / 100) ** (1 / 12)
  const marketFactor =
    ((100 + (marketRate ?? rate)) / (100 + inflation)) ** (1 / 12)
  // Investable assets earn returns. Principal is paid from income outside the
  // net monthly contribution. The remaining nominal debt loses purchasing power.
  const assets = capital + debt
  let market = assets * marketShare * (1 - shock / 100)
  let outside = assets * (1 - marketShare)
  const balances = [market + outside - debt]
  const principal = [0],
    interest = [0],
    liabilities = [debt]
  let shortfall = null
  for (let m = 1; m <= years * 12; m++) {
    const sampled = returns?.[m - 1]
    market *=
      sampled ?? (shock > 0 && m <= recovery ? recoveryFactor : marketFactor)
    outside *= sampled ?? factor
    const flow = monthly + (m > after ? release : 0)
    const share =
      flow < 0 && market + outside > 0
        ? market / (market + outside)
        : marketShare
    market += flow * share
    outside += flow * (1 - share)
    const schedule = debtMonth(debt, after, debtRate, inflation, m)
    // Round-off when the final withdrawal exactly exhausts both buckets.
    if (Math.abs(market + outside) < 1e-6) {
      market = 0
      outside = 0
    }
    const next = market + outside - schedule.outstanding
    if (market + outside < 0) {
      shortfall = m
      break
    }
    if (!Number.isFinite(next) || next > Number.MAX_SAFE_INTEGER)
      throw Error('Giá trị vượt giới hạn tính toán. Giảm kỳ hạn hoặc lợi suất.')
    balances.push(next)
    principal.push(principal.at(-1) + schedule.principal)
    interest.push(interest.at(-1) + schedule.interest)
    liabilities.push(schedule.outstanding)
  }
  const milestones = [100e6, 500e6, 1e9, 2e9]
    .filter((x) => x < target)
    .concat(target)
    .map((value) => ({ value, month: balances.findIndex((v) => v >= value) }))
  return {
    target,
    principal,
    interest,
    liabilities,
    balances,
    shortfall,
    milestones,
    eta: milestones.at(-1).month,
  }
}

export function debtMonth(debt, term, rate, inflation, month) {
  if (!debt || month > term)
    return { outstanding: 0, principal: 0, interest: 0 }
  const before = (debt * (term - month + 1)) / term
  const discount = (1 + inflation / 100) ** (month / 12)
  return {
    outstanding: (debt * (term - month)) / term / discount,
    principal: debt / term / discount,
    interest: (before * rate) / 1200 / discount,
  }
}
