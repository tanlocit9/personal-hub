import { confirmAdvances, valueLedger } from './ledger.js'
import { historyRows } from './performance.js'
import { validTimestamp } from './reconcile.js'
import { defaults } from './goals.js'
import { allocationDefaults } from './fireCapital.js'

const format = 'personal-hub-investments'
export const maxBytes = 2 * 1024 * 1024
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
async function digest(book) {
  const bytes = new TextEncoder().encode(JSON.stringify(book))
  if (bytes.length > maxBytes - 512) throw Error('Sổ vượt giới hạn 2 MiB.')
  if (!globalThis.crypto?.subtle)
    throw Error('Cần HTTPS hoặc localhost để kiểm tra bản sao.')
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
}
function validate({ events, marks, goals }, today) {
  if (
    !Array.isArray(events) ||
    !Array.isArray(marks) ||
    !object(goals) ||
    !['personal', 'simulation'].includes(goals.mode) ||
    [
      'bank',
      'other',
      'debt',
      ...Object.keys(defaults()),
      ...Object.keys(allocationDefaults),
    ].some((k) => !Object.hasOwn(goals, k)) ||
    Object.values(goals).some((v) => typeof v !== 'string') ||
    ['includeBank', 'includeOther', 'includeMarket'].some(
      (k) => !['yes', 'no'].includes(goals[k]),
    ) ||
    events.some(
      (e) =>
        !object(e) ||
        [e.symbol, e.messageId, e.source].some(
          (v) => v != null && typeof v !== 'string',
        ),
    )
  )
    throw Error('Sổ hoặc mục tiêu không hợp lệ.')
  valueLedger(events, null, today)
  let last = ''
  for (const { session, prices, index, evidence: ev } of marks) {
    if (
      !object(prices) ||
      session <= last ||
      (index != null && !(Number.isFinite(index) && index > 0))
    )
      throw Error('Kiểm tra phiên và chỉ số.')
    last = session
    if (ev == null) continue
    if (!['manual', 'omni-query'].includes(ev.source))
      throw Error('Sai nguồn giá.')
    const { sourceUnit, fetchedAt, dataVersions: v } = ev
    if (
      [sourceUnit, fetchedAt, v].some((x) => x != null) &&
      (ev.source !== 'omni-query' ||
        !['VND', 'thousand-VND'].includes(sourceUnit) ||
        !validTimestamp(fetchedAt) ||
        !object(v) ||
        Object.keys(v).length !== Object.keys(prices).length ||
        Object.keys(prices).some((k) => typeof v[k] !== 'string' || !v[k]))
    )
      throw Error('Sai phiên bản giá.')
  }
  historyRows(events, marks, today)
}
export async function encodeBackup({ events, marks, goals }, today) {
  const book = { events, marks, goals }
  validate(book, today)
  return JSON.stringify({
    format,
    version: 1,
    book,
    sha256: await digest(book),
  })
}
export async function parseBackup(text, today, ask) {
  const data = JSON.parse(text)
  if (data?.format !== format || data.version !== 1 || !object(data.book))
    throw Error('Sai định dạng hoặc phiên bản sao lưu.')
  if ((await digest(data.book)) !== data.sha256)
    throw Error('Dữ liệu bản sao đã thay đổi.')
  validate(data.book, today)
  const { events, marks, goals } = data.book
  return { events: confirmAdvances(events, today, ask, true), marks, goals }
}
