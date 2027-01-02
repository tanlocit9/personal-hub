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

// Omni emits UTC. Also accept RFC 3339 offsets and fractional seconds.
export function validTimestamp(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(
      value,
    ) ||
    !Number.isFinite(Date.parse(value))
  )
    return false
  const day = value.slice(0, 10)
  return new Date(day).toISOString().startsWith(day)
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
  const { source, sourceUnit, fetchedAt, dataVersions } = data
  if (sourceUnit != null || fetchedAt != null || dataVersions != null) {
    if (
      source !== 'omni-query' ||
      !['VND', 'thousand-VND'].includes(sourceUnit) ||
      !validTimestamp(fetchedAt) ||
      !dataVersions ||
      Object.keys(dataVersions).length !== Object.keys(data.prices).length ||
      Object.keys(data.prices).some(
        (k) => typeof dataVersions[k] !== 'string' || !dataVersions[k],
      )
    )
      throw Error('Thiếu thông tin nguồn giá Omni.')
  }
  return {
    session: data.session,
    prices: data.prices,
    evidence: source ? { source, sourceUnit, fetchedAt, dataVersions } : null,
  }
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
  const changed = new Set(incoming.map((m) => m.session))
  const last = new Map()
  const warnings = []
  for (const mark of sorted) {
    for (const [code, price] of Object.entries(mark.prices)) {
      const prior = last.get(code)
      if (
        prior &&
        (changed.has(mark.session) || changed.has(prior.session)) &&
        (price < prior.price / 5 || price > prior.price * 5)
      )
        warnings.push(
          code +
            ' ' +
            prior.session +
            ' (' +
            prior.price +
            ') → ' +
            mark.session +
            ' (' +
            price +
            ')',
        )
      last.set(code, { price, session: mark.session })
    }
  }
  for (const mark of incoming) {
    const old = marks.find((m) => m.session === mark.session)
    for (const [code, price] of Object.entries(mark.prices)) {
      const prior = old?.prices[code]
      if (prior && (price < prior / 5 || price > prior * 5))
        warnings.push(code + ' ' + mark.session + ' ' + prior + ' → ' + price)
    }
  }
  if (
    warnings.length &&
    !confirm(
      'Biến động giá bất thường, kiểm tra đơn vị VND/cổ phiếu: ' +
        warnings.join(', '),
    )
  )
    return null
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
  return {
    pending,
    receivable,
    available: Math.max(0, cash - receivable),
    advanced: Math.max(0, receivable - cash),
  }
}

export function canUndo(events, hasSavedEvents) {
  if (!events.length) return false
  if (!hasSavedEvents) return true
  const id = events.at(-1).messageId
  return id ? events.some((e) => e.messageId !== id) : events.length > 1
}
