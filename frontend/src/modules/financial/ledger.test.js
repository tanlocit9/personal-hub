import test from 'node:test'
import assert from 'node:assert/strict'
import { valueLedger } from './ledger.js'
const day = '2026-01-05'
const deposit = { day, kind: 'deposit', amount: 10000 }
const buy = { day, kind: 'buy', qty: 100, amount: 10, fee: 10, symbol: 'AAA' }
const snapshot = { format: 'omni-close-v1', session: day, prices: { AAA: 20 } }
const calculate = (events, s = snapshot) =>
  valueLedger([deposit, ...events], s, day)
test('weighted cost, partial sale, dividend, withdrawal and NAV', () => {
  const events = [
    buy,
    { ...buy, amount: 20 },
    { ...buy, kind: 'sell', amount: 20 },
    { day, kind: 'dividend', symbol: 'AAA', amount: 100 },
    { day, kind: 'withdraw', amount: 50 },
  ]
  assert.deepEqual(calculate(events), {
    cash: 9020,
    realized: 480,
    income: 100,
    nav: 11020,
    rows: [{ symbol: 'AAA', qty: 100, cost: 1510, value: 2000 }],
  })
  assert.equal(calculate([buy, { ...buy, kind: 'sell' }]).rows.length, 0)
})
test('incomplete marks hide NAV and bad snapshots fail', () => {
  assert.equal(calculate([buy], null).nav, null)
  assert.equal(calculate([buy, { ...buy, symbol: 'BBB' }]).nav, null)
  for (const patch of [
    { session: '2026-01-04' },
    { session: '2026-01-06' },
    { prices: { AAA: 0 } },
    { format: 'bad' },
  ])
    assert.throws(() => calculate([buy], { ...snapshot, ...patch }))
})
test('rejects overspend, invalid lots, reversed dates and short sales', () => {
  for (const patch of [
    { qty: 1 },
    { day: '2026-01-04' },
    { kind: 'sell' },
    { fee: -1 },
    { amount: 1000 },
  ])
    assert.throws(() => calculate([{ ...buy, ...patch }]))
})
