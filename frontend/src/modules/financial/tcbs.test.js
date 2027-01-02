import test from 'node:test'
import assert from 'node:assert/strict'
import { combine, parseDaily } from './tcbs.js'
import { valueLedger } from './ledger.js'
const message = {
  message_id: 'synthetic',
  subject: 'Thông báo kết quả giao dịch ngày 05/01/2026',
}
const row =
  '05/01/2026 07/01/2026 Mua(Buy) AAA TCBS-Trade 100 10,000 1,000,000 300 0 1,000,300'
const text =
  '1 ' + row + '\n2 ' + row + '\nTổng cộng 200 2,000,000 600 0 2,000,600'
test('keep separate fills, prevent repeat import or manual overlap', () => {
  const trades = parseDaily(text, message)
  assert.equal(trades.length, 2)
  const events = combine(
    [{ kind: 'deposit', day: '2026-01-02', amount: 3e6 }],
    trades,
  )
  assert.equal(valueLedger(events, null, '2026-01-06').cash, 999400)
  assert.throws(() => combine(events, trades))
  assert.throws(() => combine([{ ...trades[0], messageId: undefined }], trades))
})
test('sales retain settlement and split costs', () => {
  const [sell] = parseDaily(
    '1 05/01/2026 07/01/2026 Bán(Sell) AAA TCBS-Trade 100 10,000 1,000,000 300 1,000 998,700\nTổng cộng 100 1,000,000 300 1,000 998,700',
    message,
  )
  assert.equal(sell.fee, 1300)
  assert.equal(sell.settlement, '2026-01-07')
  assert.throws(() => valueLedger([sell], null, '2026-01-06'))
})
test('reject incomplete or inconsistent statements', () => {
  for (const bad of [
    'image',
    text.replace('200 ', '300 '),
    text.replace('1,000,300', '1'),
    text.replace('05/', '06/'),
    text.replace('2 05', '1 05'),
    text.replace('300 0', '30,0 0'),
  ])
    assert.throws(() => parseDaily(bad, message))
})

test('manual aggregate blocks split fills and partial overlaps require review', () => {
  const trades = parseDaily(text, message)
  const manual = {
    kind: 'buy',
    symbol: 'AAA',
    day: trades[0].day,
    amount: 10000,
    qty: 200,
  }
  assert.throws(() => combine([manual], trades, () => true), /Trùng tổng/)
  const partial = { ...manual, qty: 300 }
  assert.throws(() => combine([partial], trades), /đối chiếu/)
  assert.equal(combine([partial], trades, () => true).length, 3)
})
