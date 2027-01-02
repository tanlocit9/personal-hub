import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canUndo,
  importClose,
  currentClose,
  transfer,
  settlement,
  mergeCloses,
} from './reconcile.js'
import { valueLedger } from './ledger.js'
import { capitalBreakdown } from './fireCapital.js'
import {
  investmentPeriods,
  plannedBalance,
  purchasingPower,
  forecastAt,
} from './attribution.js'
import { historyRows } from './performance.js'
import { project } from './fire.js'
import { defaults, goalState } from './goals.js'
import { allocationPlan, budget, riskPaths } from './features/planning.js'

const start = '2026-01-05',
  end = '2026-02-05'
const snapshot = {
  format: 'omni-close-v1',
  session: end,
  prices: { TNG: 22000 },
  currency: 'VND',
  unit: 'per-share',
  adjusted: false,
  source: 'manual',
}
const deposit = { kind: 'deposit', amount: 30e6, day: start }
const buy = {
  kind: 'buy',
  qty: 1000,
  amount: 20000,
  fee: 0,
  symbol: 'TNG',
  day: start,
}
const events = [deposit, buy]
const yes = () => true
const no = () => false
test('new and legacy Omni files keep latest NAV when filling a historical gap', () => {
  const mark = importClose(snapshot, end, null, yes)
  const old = importClose(
    { format: snapshot.format, session: start, prices: { TNG: 20000 } },
    end,
    mark,
    yes,
  )
  const marks = mergeCloses(events, [mark], [old], end, yes)
  assert.equal(valueLedger(events, currentClose(events, marks), end).nav, 32e6)
  assert.equal(mergeCloses(events, marks, [mark], end, no), null)
  const [period] = investmentPeriods(
    events,
    historyRows(events, marks, end),
    4e9,
    8,
    'all',
  )
  assert.equal(period.points, 0.05)
  assert.ok(Math.abs(period.twr - 2 / 30) < 1e-10)
  assert.equal(
    currentClose([...events, { ...deposit, day: '2026-02-06' }], marks),
    null,
  )
})
test('unsafe price batches cannot silently revalue a holding', () => {
  for (const patch of [
    { session: '2026-01-10' },
    { session: '2026-02-06' },
    { currency: 'USD' },
    { unit: 'thousands' },
    { adjusted: true },
    { prices: { TNG: 20 } },
    { prices: { TNG: 2000000 } },
    { prices: {} },
    { source: 'unknown' },
  ])
    assert.throws(() =>
      importClose({ ...snapshot, ...patch }, end, snapshot, no),
    )
  assert.equal(
    importClose({ ...snapshot, prices: { TNG: 20 } }, end, snapshot, yes).prices
      .TNG,
    20,
  )
})
test('linked transfers preserve wealth, reverse on undo and respect bank reserve', () => {
  const before = { bank: '70000000', other: '0', debt: '0' }
  const event = { day: end, kind: 'deposit', source: 'bank', amount: 10e6 }
  const after = transfer(before, event, 0)
  assert.equal(after.bank, '60000000')
  assert.equal(
    capitalBreakdown(valueLedger([...events, event], snapshot, end).nav, after)
      .netWorth,
    102e6,
  )
  assert.deepEqual(transfer(after, event, 0, true), before)
  assert.deepEqual(transfer(after, { ...event, kind: 'withdraw' }, 0), before)
  assert.throws(() => transfer(before, event, 61e6))
  assert.throws(() => transfer({ ...before, bank: '' }, event, 0))
  assert.deepEqual(transfer(before, deposit, 0), before)
})
test('sales in transit are not free cash until their settlement date', () => {
  const sales = [
    {
      source: 'tcbs',
      kind: 'sell',
      day: start,
      settlement: '2026-01-07',
      qty: 100,
      amount: 20000,
      fee: 5000,
    },
  ]
  assert.equal(settlement(sales, start, 3e6).available, 1005000)
  assert.equal(settlement(sales, '2026-01-07', 3e6).available, 3e6)
})
test('a zero start still reports monthly contribution and profit', () => {
  const rows = [
    { day: start, nav: 10e6 },
    { day: '2026-01-30', nav: 0 },
    { day: '2026-02-02', nav: 10e6 },
    { day: end, nav: 12e6 },
  ]
  const flows = [
    { kind: 'withdraw', day: rows[1].day, amount: 10e6 },
    { kind: 'deposit', day: rows[2].day, amount: 10e6 },
  ]
  const [feb, jan] = investmentPeriods(flows, rows, 4e9, 8, 'month')
  assert.equal(feb.twr, null)
  assert.equal(feb.netFlow, 10e6)
  assert.equal(feb.profit, 2e6)
  assert.equal(
    feb.profit + jan.profit,
    investmentPeriods(flows, rows, 4e9, 8, 'all')[0].profit,
  )
})
const assumptions = {
  ...defaults(),
  rate: '0',
  inflation: '0',
  monthly: '10000000',
  release: '10000000',
  after: '12',
  years: '2',
}
test('straight-line principal on a net opening balance is not investment income', () => {
  const goal = goalState(assumptions, true, 80e6, 120e6)
  assert.equal(goal.result.balances[0], 80e6)
  const f = forecastAt(goal.input, goal.result, 12)
  assert.equal(f.balance, 320e6)
  assert.equal(f.saved, 120e6)
  assert.equal(f.principal, 120e6)
  assert.equal(f.outstanding, 0)
  assert.equal(f.growth, 0)
  assert.equal(goal.result.balances[13], 340e6)
  assert.equal(project({ ...goal.input, debtRate: 12 }).interest[12], 7800000)
  assert.throws(() => project({ ...goal.input, after: 0 }))
  assert.equal(
    goalState({ ...assumptions, capital: '80000000' }, false, 80e6, 120e6)
      .result.balances[12],
    200e6,
  )
})
test('historical and projected progress use the same purchasing power', () => {
  const { input, result } = goalState(
    { ...assumptions, rate: '10', inflation: '10', monthly: '0' },
    true,
    1e9,
  )
  assert.equal(
    plannedBalance(input, 1e9, '2025-01-01', '2026-01-01') / result.target,
    0.25,
  )
  assert.equal(
    purchasingPower(1.1e9, '2025-01-01', '2026-01-01', 10),
    result.balances[12],
  )
})
test('budget is opt-in and DCA respects cash floor, fees and whole lots', () => {
  assert.equal(budget({ salary: '30000000' }), null)
  assert.equal(
    budget({ salary: '30000000', expenses: '12000000', repayments: '3000000' }),
    15e6,
  )
  const book = { nav: 10e6, cash: 10e6, prices: { TNG: 20000 }, rows: [] }
  const r = allocationPlan(book, { TNG: 70, MBS: 10 }, 0, 0.15)
  assert.equal(r.positions[0].quantity, 300)
  assert.equal(r.positions[1].quantity, undefined)
  assert.equal(r.left, 3991000)
  assert.ok(r.left >= r.keep)
  assert.throws(() => allocationPlan(book, { TNG: 105 }, 0, 0))
})
test('seeded risk illustration is repeatable and converges to baseline at zero volatility', () => {
  const { input, result } = goalState(assumptions, true, 80e6, 120e6)
  const noRisk = riskPaths(input, 0, 10)
  assert.equal(noRisk.median, result.balances.at(-1))
  assert.equal(noRisk.reached, 0)
  assert.deepEqual(riskPaths(input, 15, 50), riskPaths(input, 15, 50))
  assert.throws(() => riskPaths(input, -1))
})

test('merge compares changed sessions in chronological order even across missing symbols', () => {
  const a = { session: start, prices: { TNG: 20000 } }
  const b = { session: end, prices: { TNG: 20000000 } }
  const gap = { session: '2026-01-06', prices: { AAA: 10000 } }
  assert.equal(mergeCloses([deposit], [], [b, gap, a], end, no), null)
  assert.equal(mergeCloses(events, [b], [a], end, no), null)
  assert.deepEqual(mergeCloses(events, [], [b, a], end, yes), [a, b])
})
test('query evidence survives import and replacement clears old versions', () => {
  const dataVersions = { TNG: 'v1' }
  const mark = importClose(
    {
      ...snapshot,
      source: 'omni-query',
      dataVersions,
      sourceUnit: 'VND',
      fetchedAt: start + 'T00:00:00Z',
    },
    end,
    null,
    no,
  )
  assert.deepEqual(mark.evidence.dataVersions, dataVersions)
  const other = importClose(snapshot, end, null, no)
  assert.equal(
    mergeCloses(events, [mark], [other], end, yes)[0].evidence.dataVersions,
    undefined,
  )
  assert.throws(() =>
    importClose({ ...snapshot, dataVersions }, end, null, yes),
  )
})
test('undo keeps persisted books nonempty and allows an unsaved first row', () => {
  assert.equal(canUndo([deposit], true), false)
  assert.equal(canUndo([deposit], false), true)
  assert.equal(canUndo(events, true), true)
  assert.equal(canUndo([{ messageId: 'm' }, { messageId: 'm' }], true), false)
})
test('withdrawal replay reserves net proceeds through the day before settlement', () => {
  const sale = {
    ...buy,
    kind: 'sell',
    source: 'tcbs',
    messageId: 'm',
    line: 1,
    settlement: '2026-01-07',
  }
  const withdraw = { kind: 'withdraw', amount: 10000001, day: '2026-01-06' }
  assert.throws(
    () => valueLedger([...events, sale, withdraw], null, end),
    /TCBS/,
  )
  assert.throws(() => valueLedger([...events, sale, sale], null, end), /TCBS/)
  assert.throws(
    () =>
      valueLedger(
        [...events, { ...sale, settlement: '2026-01-01' }],
        null,
        end,
      ),
    /TCBS/,
  )
  assert.equal(
    valueLedger(
      [...events, sale, { ...withdraw, day: sale.settlement }],
      null,
      end,
    ).cash,
    19999999,
  )
})
test('exact depletion is independent of market allocation', () => {
  const base = {
    ...goalState(assumptions, true, 12e6).input,
    marketShare: 1 / 3,
    monthly: -1e6,
    years: 1,
  }
  const r = project(base)
  assert.equal(r.shortfall, null)
  assert.equal(r.balances.at(-1), 0)
  assert.equal(project({ ...base, capital: 11999999 }).shortfall, 12)
})
