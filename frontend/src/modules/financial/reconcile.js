import { valueLedger } from './ledger.js'
import { quotes, historyRows } from './performance.js'

export function transfer(external, event, reserve, undo = false) {
  if (event.source !== 'bank') return external
  const direction =
    event.kind === 'deposit' ? -1 : event.kind === 'withdraw' ? 1 : 0
  const bank =
    Number(external.bank) + direction * (undo ? -1 : 1) * event.amount
  if (
    !direction ||
    !/^\d+$/.test(external.bank) ||
    !Number.isSafeInteger(bank) ||
    bank < 0 ||
    bank < Number(reserve)
  )
    throw Error(
      'Kiểm tra số dư ngân hàng và quỹ dự phòng trước khi chuyển tiền.',
    )
  return { ...external, bank: String(bank) }
}

export function currentClose(events, marks) {
  const last = marks.at(-1)
  return last && last.session >= events.at(-1)?.day ? quotes(last) : null
}

export function importClose(data, today, previous, confirm) {
  valueLedger([], data, today)
  if (
    !data ||
    [0, 6].includes(new Date(data.session).getUTCDay()) ||
    Object.entries({
      currency: 'VND',
      unit: 'per-share',
      adjusted: false,
    }).some(([key, value]) => key in data && data[key] !== value) ||
    ('source' in data && !['manual', 'omni-query'].includes(data.source))
  )
    throw Error('Cần phiên trong tuần và giá gốc theo VND/cổ phiếu.')
  const odd = Object.entries(data.prices).filter(([code, price]) => {
    const last = previous?.prices?.[code]
    return price < 1000 || (last && (price < last / 5 || price > last * 5))
  })
  if (
    odd.length &&
    !confirm(
      'Kiểm tra giá bất thường (VND/cổ phiếu) · ' +
        odd.map(([s, p]) => s + ' ' + p.toLocaleString('vi-VN')).join(', ') +
        '. Xác nhận để tiếp tục.',
    )
  )
    throw Error('Đã hủy nạp giá.')
  return { session: data.session, prices: data.prices }
}

export function mergeCloses(events, marks, incoming, today, confirm) {
  const next = new Map(marks.map((m) => [m.session, m]))
  const replace = incoming.some((m) => next.has(m.session))
  for (const m of incoming)
    next.set(m.session, { ...next.get(m.session), ...m })
  const sorted = [...next.values()].sort((a, b) =>
    a.session.localeCompare(b.session),
  )
  historyRows(events, sorted, today)
  if (replace && !confirm('Thay giá các ngày đã có trong lịch sử?')) return null
  return sorted
}

export function settlement(events, day, cash) {
  const pending = events.filter(
    (e) =>
      e.source === 'tcbs' &&
      e.kind === 'sell' &&
      e.day <= day &&
      e.settlement > day,
  )
  const receivable = pending.reduce((n, e) => n + e.amount * e.qty - e.fee, 0)
  return { pending, receivable, available: cash - receivable }
}
