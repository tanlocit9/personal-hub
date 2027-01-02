import test from 'node:test'
import assert from 'node:assert/strict'
import { checkManualTrade } from './tcbs.js'
import { confirmAdvances, valueLedger } from './ledger.js'
import { settlement, importClose } from './reconcile.js'

const day = '2026-01-05',
  due = '2026-01-07'
const trade = {
  day,
  kind: 'buy',
  symbol: 'TNG',
  qty: 100,
  amount: 20000,
  fee: 0,
}
const fill = {
  ...trade,
  source: 'tcbs',
  messageId: 'a',
  line: 1,
  settlement: due,
}
const no = () => false,
  yes = () => true
test('broker first: reject exact and aggregated manual duplicates; review partials', () => {
  assert.throws(() => checkManualTrade([fill], trade, yes), /trùng/)
  const fills = [fill, { ...fill, line: 2 }]
  assert.throws(
    () => checkManualTrade(fills, { ...trade, qty: 200 }, yes),
    /Trùng tổng/,
  )
  assert.throws(
    () => checkManualTrade(fills, { ...trade, qty: 300 }, no),
    /đối chiếu/,
  )
  checkManualTrade(fills, { ...trade, qty: 300 }, yes)
  checkManualTrade([trade], trade, no)
})
test('advance includes fees, must be reconfirmed on import, and expires at settlement', () => {
  const sale = { ...fill, kind: 'sell', messageId: 'b' }
  const next = { ...trade, symbol: 'MBS', amount: 19000, fee: 500 }
  const entries = [{ day, kind: 'deposit', amount: 2100000 }, fill, sale, next]
  assert.throws(() => confirmAdvances(entries, due, no), /ứng trước/)
  assert.equal(next.advance, undefined)
  const ok = confirmAdvances(entries, due, yes)
  assert.equal(ok[3].advance, 1800500)
  assert.deepEqual(confirmAdvances(ok, due, no), ok)
  assert.throws(() => confirmAdvances(ok, due, no, true))
  const cash = valueLedger(ok, null, due).cash
  assert.equal(settlement(ok, day, cash).available, 0)
  assert.equal(settlement(ok, day, cash).advanced, 1800500)
  assert.equal(settlement(ok, due, cash).available, cash)
  ok[3].day = due
  assert.equal(confirmAdvances(ok, due, no)[3].advance, undefined)
})
test('reject incomplete timestamps before save while allowing explicit offsets', () => {
  const read = (fetchedAt) =>
    importClose(
      {
        format: 'omni-close-v1',
        session: day,
        prices: { TNG: 20000 },
        source: 'omni-query',
        sourceUnit: 'VND',
        dataVersions: { TNG: 'v1' },
        fetchedAt,
      },
      day,
      null,
      no,
    )
  for (const bad of [
    day,
    day + 'T00:00:00',
    '2026-02-30T00:00:00Z',
    day + 'T24:00:00Z',
  ])
    assert.throws(() => read(bad))
  for (const ok of [day + 'T00:00:00Z', day + 'T12:30:00.123+07:00'])
    assert.equal(read(ok).evidence.fetchedAt, ok)
})
