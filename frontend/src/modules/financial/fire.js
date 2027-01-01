// All balances use today's purchasing power. Contributions are made at month end.
export function project({
  shock = 0,
  recovery = 24,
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
  if (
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
  const balances = [capital * (1 - shock / 100)]
  let shortfall = null
  for (let m = 1; m <= years * 12; m++) {
    const next =
      balances[m - 1] * (shock > 0 && m <= recovery ? recoveryFactor : factor) +
      monthly +
      (m > after ? release : 0)
    if (next < 0) {
      shortfall = m
      break
    }
    if (next > Number.MAX_SAFE_INTEGER)
      throw Error('Giá trị vượt giới hạn tính toán. Giảm kỳ hạn hoặc lợi suất.')
    balances.push(next)
  }
  const milestones = [100e6, 500e6, 1e9, 2e9]
    .filter((x) => x < target)
    .concat(target)
    .map((value) => ({ value, month: balances.findIndex((v) => v >= value) }))
  return {
    target,
    balances,
    shortfall,
    milestones,
    eta: milestones.at(-1).month,
  }
}
