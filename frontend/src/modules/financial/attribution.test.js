import test from 'node:test'
import assert from 'node:assert/strict'
import { capitalBreakdown } from './fireCapital.js'
import { investmentPeriods, monthsImpact } from './attribution.js'
import { project } from './fire.js'
import { defaults, goalState } from './goals.js'
const assets = { bank: '70000000', other: '5000000', debt: '10000000' }
const reserve = { reserve: '20000000' }
test('deduct liabilities and reserve once, apply exclusion rules', () => {
  const basis = capitalBreakdown(30e6, assets, reserve)
  assert.equal(basis.netWorth, 95e6)
  assert.equal(basis.eligible, 70e6)
  assert.equal(goalState(defaults(), true, basis.eligible).progress, 0.0175)
  assert.equal(
    capitalBreakdown(30e6, assets, { ...reserve, includeBank: 'no' }).eligible,
    20e6,
  )
  assert.equal(
    capitalBreakdown(30e6, assets, {
      ...reserve,
      includeMarket: 'no',
      includeOther: 'yes',
    }).eligible,
    45e6,
  )
  assert.equal(
    capitalBreakdown(40e6, { ...assets, bank: '60000000' }, reserve).eligible,
    70e6,
  )
})
test('missing balances, oversized reserve, no trading account and negative wealth', () => {
  assert.equal(capitalBreakdown(null, assets).eligible, null)
  assert.equal(capitalBreakdown(0, assets).eligible, 60e6)
  assert.equal(capitalBreakdown(30e6, { ...assets, debt: '' }).eligible, null)
  assert.equal(
    capitalBreakdown(30e6, assets, { reserve: '70000001' }).eligible,
    null,
  )
  const debt = capitalBreakdown(30e6, { ...assets, debt: '110000000' })
  const g = goalState(defaults(), true, debt.eligible)
  assert.equal(g.amount, -10e6)
  assert.equal(g.remaining, 4010e6)
  assert.equal(g.result, undefined)
})
const rows = [
  { day: '2024-12-31', nav: 20e6 },
  { day: '2025-12-31', nav: 35e6 },
  { day: '2026-12-31', nav: 30e6 },
]
const events = [
  { kind: 'deposit', day: '2025-12-31', amount: 10e6 },
  { kind: 'dividend', day: '2025-07-01', amount: 1e6 },
  { kind: 'withdraw', day: '2026-10-01', amount: 3e6 },
]
test('annual and total investment attribution remove transfers and count dividends once', () => {
  const [loss, gain, all] = investmentPeriods(events, rows, 4e9, 10)
  assert.equal(gain.profit, 5e6)
  assert.equal(gain.points, 0.125)
  assert.equal(gain.expectedProfit, 2e6)
  assert.equal(gain.difference, 3e6)
  assert.equal(loss.profit, -2e6)
  assert.equal(all.profit, 3e6)
  assert.equal(all.netFlow, 7e6)
})
test('replace just the investment difference, never extrapolate from stale prices', () => {
  const { input, result } = goalState(
    { ...defaults(), monthly: '7000000', rate: '10' },
    true,
    70e6,
  )
  const [r] = investmentPeriods(events, rows.slice(0, 2), 4e9, 10)
  assert.equal(
    monthsImpact(r, input, result, r.end, 35e6),
    project({ ...input, capital: 67e6 }).eta - result.eta,
  )
  assert.equal(monthsImpact(r, input, result, r.end, 40e6), null)
  const slow = { ...input, monthly: 1e6, rate: 8.15 }
  assert.equal(monthsImpact(r, slow, project(slow), r.end, 35e6), null)
})
test('loss and market return affect only eligible investment portion', () => {
  const input = {
    ...goalState(defaults(), true, 100e6).input,
    rate: 0,
    monthly: 0,
    inflation: 0,
    marketShare: 0.3,
  }
  assert.equal(project({ ...input, shock: 30 }).balances[0], 91e6)
  assert.ok(
    Math.abs(project({ ...input, marketRate: 10 }).balances[12] - 103e6) < 0.01,
  )
  assert.equal(
    project({ ...input, marketShare: 0, marketRate: 50 }).balances[12],
    100e6,
  )
})
