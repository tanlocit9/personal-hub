import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeBackup, parseBackup } from './backup.js'
import { valueLedger, confirmAdvances } from './ledger.js'
import { defaults } from './goals.js'
import { allocationDefaults } from './fireCapital.js'
import { historyRows } from './performance.js'
const day = '2026-01-05'
const trade = {
  day,
  symbol: 'AAA',
  fee: 0,
  amount: 10000,
  qty: 100,
  kind: 'buy',
}
const events = [
  { day, kind: 'deposit', amount: 2000000, source: 'bank' },
  trade,
  { ...trade, kind: 'split', before: 100, qty: 200, amount: 0 },
  { ...trade, kind: 'stockDividend', qty: 7, amount: 0 },
  { ...trade, kind: 'rights', qty: 3, fee: 200 },
]
const goals = {
  ...defaults(),
  ...allocationDefaults,
  bank: '200',
  other: '',
  debt: '0',
  mode: 'personal',
}
const marks = [
  {
    session: day,
    index: 1200,
    prices: { AAA: 5000 },
    evidence: {
      source: 'omni-query',
      sourceUnit: 'VND',
      fetchedAt: day + 'T09:00:00Z',
      dataVersions: { AAA: 'v1' },
    },
  },
]
const book = { events, marks, goals }
const replay = (rows) => valueLedger(rows, null, day)
test('splits preserve cost and cash, rights include fees, odd lots can close', () => {
  const stock = replay(events.slice(0, 4))
  assert.equal(stock.rows[0].qty, 207)
  assert.equal(stock.rows[0].cost, 1000000)
  assert.equal(stock.income, 0)
  assert.equal(stock.cash, 1000000)
  const reverse = replay([...events, { ...events[2], before: 210, qty: 21 }])
  assert.equal(reverse.rows[0].qty, 21)
  assert.equal(reverse.rows[0].cost, 1030200)
  assert.equal(reverse.cash, 969800)
  assert.equal(historyRows(events, marks, day)[0].nav, 2019800)
  const sale = replay([...events, { ...trade, kind: 'sell', qty: 210 }])
  assert.equal(sale.realized, 1069800)
  assert.deepEqual(sale.rows, [])
})
test('invalid corporate actions are rejected', () => {
  for (const row of [
    { ...events[2], before: 99 },
    { ...events[2], qty: 100 },
    { ...events[3], qty: 0.5 },
    { ...events[3], fee: 1 },
    { ...events[4], qty: 100 },
  ])
    assert.throws(() => replay([...events.slice(0, 2), row]))
  assert.throws(() => replay([events[3]]))
})
test('rights using unsettled proceeds need confirmation again on restore', async () => {
  const rows = [
    ...events.slice(0, 2),
    {
      ...trade,
      source: 'tcbs',
      messageId: 'm',
      line: 1,
      kind: 'sell',
      settlement: '2026-01-07',
    },
    { ...events[4], qty: 100 },
  ]
  const checked = confirmAdvances(rows, day, () => true)
  assert.equal(checked.at(-1).advance, 200)
  const data = await encodeBackup({ ...book, events: checked }, day)
  await assert.rejects(
    parseBackup(data, day, () => false),
    /ứng trước/,
  )
  assert.deepEqual((await parseBackup(data, day, () => true)).events, checked)
})
test('backup round trip preserves evidence and goals without server identity', async () => {
  const data = await encodeBackup(
    { ...book, revision: 55, csrf: 'secret' },
    day,
  )
  assert.ok(!data.includes('secret'))
  assert.deepEqual(await parseBackup(data, day, () => false), book)
  await assert.rejects(
    parseBackup(data.replace('1200', '1201'), day),
    /thay đổi/,
  )
  await assert.rejects(
    parseBackup(data.replace('"version":1', '"version":2'), day),
    /phiên bản/,
  )
  await assert.rejects(parseBackup(JSON.stringify(events), day))
  for (const bad of [
    { goals: {} },
    { marks: [...marks, ...marks] },
    { marks: [{ ...marks[0], prices: {} }] },
    { marks: [{ ...marks[0], evidence: { source: 'invalid' } }] },
  ])
    await assert.rejects(encodeBackup({ ...book, ...bad }, day))
})
