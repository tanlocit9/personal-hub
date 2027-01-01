import test from 'node:test'
import assert from 'node:assert/strict'
import { performance, historyRows } from './performance.js'
import { project } from './fire.js'
const first = '2025-01-01',
  mid = '2025-07-02',
  last = '2026-01-01'
const rows = [
  { day: first, nav: 1000, index: 100 },
  { day: mid, nav: 1600 },
  { day: last, nav: 1760, index: 110 },
]
const flow = { day: mid, kind: 'deposit', amount: 500 }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8)
test('time weighting neutralizes contributions while XIRR discounts actual days', () => {
  const r = performance(
    [flow, { day: mid, kind: 'dividend', amount: 100 }],
    rows,
  )
  near(r.twr, 0.21)
  near(r.annual, 0.21)
  assert.ok(!('index' in r))
  near(1000 * (1 + r.xirr) + 500 * (1 + r.xirr) ** (183 / 365), 1760)
  near(r.planned(0), 1500)
})
test('missing close at a flow blocks TWR but not XIRR', () => {
  const r = performance([flow], [rows[0], rows[2]])
  assert.equal(r.twr, null)
  assert.deepEqual(r.missing, [mid])
  assert.ok(r.xirr > 0)
  assert.equal(performance([], []), null)
})
test('withdrawal, cash-only returns and negative performance', () => {
  const r = performance(
    [{ ...flow, kind: 'withdraw' }],
    [rows[0], { day: mid, nav: 500 }, { day: last, nav: 500 }],
  )
  near(r.twr, 0)
  near(r.xirr, 0)
  near(performance([], [rows[0], { day: last, nav: 800 }]).xirr, -0.2)
})
test('historical valuation uses historical trades and rejects missing quotes', () => {
  const events = [
    { ...flow, day: first, amount: 2000 },
    { day: mid, kind: 'buy', qty: 100, amount: 10, symbol: 'AAA', fee: 10 },
  ]
  const marks = [
    { session: first, prices: {} },
    { session: last, prices: { AAA: 11 } },
  ]
  assert.deepEqual(
    historyRows(events, marks, last).map((r) => r.nav),
    [2000, 2090],
  )
  assert.throws(() =>
    historyRows(events, [{ session: last, prices: {} }], last),
  )
})
test('stress is immediate, then nominal price recovers independently of savings', () => {
  const input = {
    capital: 100000,
    monthly: 0,
    rate: 8,
    inflation: 0,
    years: 5,
    spend: 1000,
    withdrawal: 3,
    release: 0,
    after: 0,
  }
  const stressed = project({ ...input, shock: 30, recovery: 24 })
  near(stressed.balances[0], 70000)
  near(stressed.balances[24], 100000)
  near(stressed.balances[36], 108000)
  assert.ok(
    project({ ...input, shock: 30, recovery: 24, monthly: 1 }).balances[24] >
      100024,
  )
  assert.throws(() => project({ ...input, shock: 100 }))
})
