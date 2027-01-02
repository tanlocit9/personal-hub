import test from 'node:test'
import assert from 'node:assert/strict'
import { compareVnIndex } from './features/vnIndex.js'
import { historyRows, performance } from './performance.js'
import { investmentPeriods } from './attribution.js'
import { capitalBreakdown } from './fireCapital.js'

const days = ['2025-01-01', '2026-01-01']
const events = [{ day: days[0], kind: 'deposit', amount: 1000 }]
const marks = days.map((session, i) => ({
  session,
  prices: {},
  index: 100 + i * 10,
}))
test('old index values remain stored but never enter NAV, returns or FIRE', () => {
  const rows = historyRows(events, marks, days[1])
  assert.deepEqual(
    rows,
    days.map((day) => ({ day, nav: 1000 })),
  )
  assert.equal(marks[1].index, 110)
  const decorated = rows.map((r, i) => ({ ...r, index: marks[i].index }))
  const r = performance(events, decorated)
  assert.ok(!('index' in r || 'index' in r.start || 'index' in r.end))
  assert.equal(r.twr, 0)
  assert.deepEqual(
    investmentPeriods(events, decorated, 10000, 8),
    investmentPeriods(events, rows, 10000, 8),
  )
})
test('separate benchmark requires both exact dates and valid TWR', () => {
  const stats = performance(events, historyRows(events, marks, days[1]))
  const prices = new Map([[days[0], 100]])
  assert.equal(compareVnIndex(stats, prices), null)
  prices.set(days[1], 110)
  assert.ok(Math.abs(compareVnIndex(stats, prices).change - 0.1) < 1e-9)
  assert.equal(compareVnIndex({ ...stats, twr: null }, prices), null)
})
test('missing assumptions do not create a fictitious goal or expected gain', () => {
  const [p] = investmentPeriods(
    events,
    historyRows(events, marks, days[1]),
    null,
    null,
  )
  assert.equal(p.points, null)
  assert.equal(p.expectedProfit, null)
  assert.equal(p.benchmark, null)
  assert.equal(p.twr, 0)
})
test('excluded assets do not block FIRE, incomplete net worth stays unknown', () => {
  const assets = { bank: '500', other: '', debt: '100' }
  const base = capitalBreakdown(1000, assets)
  assert.equal(base.netWorth, null)
  assert.equal(base.eligible, 1400)
  assert.equal(
    capitalBreakdown(1000, assets, { includeOther: 'yes' }).eligible,
    null,
  )
  assert.equal(
    capitalBreakdown(1000, { debt: '100' }, { includeBank: 'no' }).eligible,
    900,
  )
  assert.equal(capitalBreakdown(1000, { bank: '500' }).eligible, null)
})
