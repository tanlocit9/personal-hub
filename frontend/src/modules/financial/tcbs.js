function check(ok) {
  if (!ok) throw Error('Sai định dạng hoặc tổng tiền TCBS. Kiểm tra PDF gốc.')
}
function date(value) {
  check(/^\d\d\/\d\d\/\d{4}$/.test(value))
  const iso = value.split('/').reverse().join('-')
  check(
    Number.isFinite(Date.parse(iso)) &&
      new Date(iso).toISOString().startsWith(iso),
  )
  return iso
}
function number(v) {
  check(/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(v))
  const n = Number(v.replaceAll(',', ''))
  check(Number.isSafeInteger(n))
  return n
}

export function parseDaily(text, message) {
  const expected = date(
    message.subject.match(/giao dịch ngày (\d{2}\/\d{2}\/\d{4})/u)?.[1] ?? '',
  )
  const rows = []
  let totals
  for (const line of text.normalize('NFC').split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/)
    if (parts[0] === 'Tổng' && parts[1] === 'cộng') {
      check(!totals && parts.length === 7)
      totals = parts.slice(2).map(number)
      continue
    }
    if (!/^\d+$/.test(parts[0]) && !/\((Buy|Sell)\)/i.test(line)) continue
    check(!totals && parts.length >= 12 && number(parts[0]) === rows.length + 1)
    const [, trade, settle, side, symbol] = parts
    const day = date(trade),
      settlement = date(settle)
    const kind =
      side === 'Mua(Buy)' ? 'buy' : side === 'Bán(Sell)' ? 'sell' : null
    check(
      day === expected &&
        settlement >= day &&
        kind &&
        /^[A-Z][A-Z0-9]{2,9}$/.test(symbol),
    )
    const [qty, amount, gross, commission, tax, net] = parts
      .slice(-6)
      .map(number)
    const fee = commission + tax
    check(
      qty > 0 &&
        amount > 0 &&
        gross === qty * amount &&
        net === gross + (kind === 'buy' ? fee : -fee),
    )
    rows.push({
      kind,
      day,
      settlement,
      symbol,
      qty,
      amount,
      gross,
      commission,
      tax,
      fee,
      net,
      source: 'tcbs',
      messageId: message.message_id,
      line: rows.length + 1,
    })
  }
  check(
    rows.length &&
      totals &&
      ['qty', 'gross', 'commission', 'tax', 'net'].every(
        (k, i) => rows.reduce((s, r) => s + r[k], 0) === totals[i],
      ),
  )
  return rows
}

// Preserve distinct fills within one statement. Require review of overlaps across reports or manual records.
export function combine(events, report) {
  if (
    !report.length ||
    report.some((row) =>
      events.some(
        (e) =>
          e.messageId === row.messageId ||
          ['day', 'kind', 'symbol', 'qty', 'amount'].every(
            (k) => row[k] === e[k],
          ),
      ),
    )
  )
    throw Error(
      'Có giao dịch trùng hoặc đã nhập. Kiểm tra sổ trước khi tiếp tục.',
    )
  return [...events, ...report].sort((a, b) => a.day.localeCompare(b.day))
}
