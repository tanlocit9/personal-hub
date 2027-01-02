import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from './overview.js'
import { valueLedger } from './ledger.js'
const day = '2026-01-05'
const buy = { day, kind: 'buy', symbol: 'AAA', amount: 10, qty: 200, fee: 5 }
const events = [
  { day, kind: 'deposit', amount: 3000 },
  buy,
  { ...buy, kind: 'sell', amount: 14, qty: 100 },
  { day, kind: 'dividend', symbol: 'AAA', amount: 10 },
  { day, kind: 'withdraw', amount: 100 },
]
const external = { bank: '1000', other: '0', debt: '500' }
const valued = valueLedger(
  events,
  { format: 'omni-close-v1', session: day, prices: { AAA: 13 } },
  day,
)
test('separates investment gains, flows and net personal wealth', () => {
  const s = summarize(events, valued, external)
  assert.equal(s.invested, 2900)
  assert.equal(s.profit, 700)
  assert.equal(s.holdings, 1300)
  assert.equal(s.netWorth, 4100)
  assert.equal(
    summarize(events, valued, { ...external, debt: '5000' }).netWorth,
    -400,
  )
})
test('incomplete inputs never imply zero debt or zero prices', () => {
  for (const debt of ['', '-1', '2.3'])
    assert.equal(
      summarize(events, valued, { ...external, debt }).netWorth,
      null,
    )
  const incomplete = summarize(events, valueLedger(events, null, day), external)
  assert.deepEqual(incomplete.missing, ['AAA'])
  assert.equal(incomplete.profit, null)
  assert.equal(incomplete.netWorth, null)
  assert.equal(
    summarize([], valueLedger([], null, day), external).valued,
    false,
  )
})
