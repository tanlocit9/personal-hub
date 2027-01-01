import test from 'node:test'
import assert from 'node:assert/strict'
import {
  investmentPeriods,
  breakdown,
  forecastAt,
  plannedBalance,
} from './attribution.js'
import { allocationDefaults } from './fireCapital.js'
import { defaults, goalState } from './goals.js'

const marks = [
  { day: '2024-12-31', nav: 30e6 },
  { day: '2025-01-31', nav: 41.5e6 },
  { day: '2025-02-28', nav: 40.67e6 },
  { day: '2025-04-30', nav: 45e6 },
]
const flows = [{ kind: 'deposit', amount: 10e6, day: '2025-01-31' }]
const groups = (unit) => investmentPeriods(flows, marks, 4e9, 8.15, unit)
test('calendar periods remove deposits, preserve gaps and compound returns', () => {
  const [gap, feb, jan] = groups('month')
  assert.match(gap.label, /Nhiều kỳ/)
  assert.equal(jan.profit, 1.5e6)
  assert.equal(jan.points, 0.0375)
  assert.ok(Math.abs(jan.twr - 0.05) < 1e-10)
  assert.ok(Math.abs(feb.twr + 0.02) < 1e-10)
  assert.equal(groups('quarter')[1].end, feb.end)
  assert.equal(groups('all')[0].profit, 5e6)
  assert.equal(groups('year').length, 1)
})
test('unpriced cash flow suppresses TWR, preserves nominal gain', () => {
  const [p] = investmentPeriods(
    [{ ...flows[0], day: '2025-01-15' }],
    marks.slice(0, 2),
    4e9,
    8,
    'month',
  )
  assert.equal(p.twr, null)
  assert.equal(p.profit, 1.5e6)
  assert.deepEqual(p.missing, ['2025-01-15'])
})
test('bank transfer cancels out of FIRE, no inferred balances', () => {
  const p = groups('month').at(-1)
  const v = {}
  assert.equal(breakdown(p, v, allocationDefaults), null)
  for (const d of [p.start, p.end]) {
    for (const k of ['other', 'debt', 'reserve']) v[d + '.' + k] = '0'
    v[d + '.bank'] = d === p.start ? '20000000' : '10000000'
  }
  assert.deepEqual(breakdown(p, v, allocationDefaults), {
    cash: 0,
    other: 0,
    delta: 1500000,
    initial: 50e6,
    final: 51.5e6,
  })
})
test('forecast uses month-end payments, step up and rejects invalid terms', () => {
  const { input, result } = goalState(
    {
      ...defaults(),
      monthly: '1000000',
      release: '500000',
      after: '2',
      rate: '0',
      inflation: '0',
    },
    true,
    30e6,
  )
  assert.deepEqual(forecastAt(input, result, 3), {
    balance: 33.5e6,
    saved: 3.5e6,
    growth: 0,
    progress: 33.5e6 / 4e9,
  })
  for (const n of [0, 1.5, 361])
    assert.equal(forecastAt(input, result, n), null)
  assert.equal(plannedBalance(input, 30e6, '2025-01-31', '2025-04-30'), 33.5e6)
  assert.equal(plannedBalance(input, null, '2025-01-31', '2025-04-30'), null)
})
