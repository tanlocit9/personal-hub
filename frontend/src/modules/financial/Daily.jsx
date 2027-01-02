import { useEffect, useState } from 'react'
import { parseDaily, combine } from './tcbs.js'
import { request } from './request.js'

const money = (n) => n.toLocaleString('vi-VN')
export function Daily({ events, update }) {
  const [inbox, setInbox] = useState(null)
  const [offset, setOffset] = useState(0)
  const [refresh, reload] = useState(0)
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [reports, setReports] = useState({})
  const [selected, select] = useState('')
  const [notice, notify] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setInbox(null)
    select('')
    request('/mail?mail_type=tcbs_daily&offset=' + offset, {
      signal: controller.signal,
    })
      .then(setInbox)
      .catch((e) => {
        if (e.name !== 'AbortError') fail(e.message)
      })
    return () => controller.abort()
  }, [offset, refresh])
  async function run(action) {
    setBusy(true)
    fail('')
    notify('')
    try {
      await action({ method: 'POST', headers: { 'x-csrf-token': inbox.csrf } })
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  function sync() {
    run(async (options) => {
      const data = await request('/mail/sync', options)
      if (
        data.label_errors.length ||
        data.message_errors.length ||
        data.extraction_error
      )
        fail(
          'Đồng bộ chưa đầy đủ. Xem lỗi trong Tài chính và kiểm tra nhãn Gmail.',
        )
      setReports({})
      setOffset(0)
      reload((v) => v + 1)
    })
  }
  async function read(message, options) {
    const id = message.message_id
    const text = await request('/tcbs/' + encodeURIComponent(id), options)
    const rows = parseDaily(text, message)
    setReports((old) => ({ ...old, [id]: rows }))
  }
  function batch() {
    run(async (options) => {
      let failed = 0
      for (const message of inbox.messages) {
        if (reports[message.message_id]) continue
        try {
          await read(message, options)
        } catch {
          failed++
        }
      }
      if (failed) fail(failed + ' thư cần kiểm tra. Chọn từng thư để xem lỗi.')
    })
  }
  const rows = reports[selected]
  return (
    <section className="daily">
      <h2>TCBS Daily · Lịch sử khớp lệnh</h2>
      <p>
        Đọc PDF từ Gmail đã kết nối trong Tài chính. Đối chiếu từng báo cáo
        trước khi ghi sổ, bắt đầu từ ngày cũ nhất. Tiền hạch toán theo ngày
        khớp. Tiền bán chưa thanh toán hiển thị riêng và được loại khỏi số tiền
        có thể rút ước tính.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!inbox && (
        <button
          className="button secondary"
          onClick={() => {
            fail('')
            reload((v) => v + 1)
          }}
        >
          Tải lại danh sách
        </button>
      )}
      {inbox && (
        <>
          {inbox.connection !== 'connected' && (
            <p>
              Kết nối Gmail tại mục Tài chính để tải báo cáo mới. Vẫn xem được
              báo cáo đã lưu.
            </p>
          )}
          <div className="daily-tools">
            <button
              className="button primary"
              disabled={busy || inbox.connection !== 'connected'}
              onClick={sync}
            >
              Đồng bộ Gmail
            </button>
            <button
              className="button secondary"
              disabled={busy || !inbox.messages.length}
              onClick={batch}
            >
              Đọc PDF cả trang
            </button>
            <button
              className="button secondary"
              disabled={busy || !offset}
              onClick={() => setOffset(offset - inbox.page_size)}
            >
              Mới hơn
            </button>
            <button
              className="button secondary"
              disabled={busy || !inbox.more}
              onClick={() => setOffset(offset + inbox.page_size)}
            >
              Cũ hơn
            </button>
          </div>
          {busy && <p role="status">Đang đọc dữ liệu…</p>}
          {!inbox.messages.length && (
            <p>
              Chưa có báo cáo. Kiểm tra nhãn TCBS Daily trong cấu hình Gmail và
              đồng bộ.
            </p>
          )}
          <div className="daily-list">
            {inbox.messages.map((m) => {
              const id = m.message_id
              return (
                <button
                  className="button"
                  key={id}
                  disabled={busy}
                  aria-pressed={selected === id}
                  onClick={() => {
                    select(id)
                    fail('')
                    notify('')
                    if (!reports[id]) run((options) => read(m, options))
                  }}
                >
                  {m.subject.replace(/của tài khoản.*/i, '')} ·{' '}
                  {events.some((e) => e.messageId === id)
                    ? 'Đã ghi'
                    : reports[id]
                    ? reports[id].length + ' lệnh'
                    : 'Đọc PDF'}
                </button>
              )
            })}
          </div>
        </>
      )}
      {rows && (
        <>
          <Trades rows={rows} />
          <p role="status">{reconcileStatus(events, rows)}</p>
          <button
            className="button primary"
            disabled={busy || events.some((e) => e.messageId === selected)}
            onClick={() => {
              fail('')
              notify('')
              try {
                if (update(combine(events, rows, (msg) => window.confirm(msg))))
                  notify(
                    'Đã ghi ' +
                      rows.length +
                      ' lệnh. Bấm Lưu thay đổi để giữ giao dịch.',
                  )
              } catch (e) {
                fail(e.message)
              }
            }}
          >
            Ghi báo cáo vào sổ
          </button>
        </>
      )}
    </section>
  )
}

function reconcileStatus(events, rows) {
  const booked = events.filter((e) => e.messageId === rows[0].messageId)
  if (!booked.length)
    return 'Chưa ghi · Kiểm tra ngày, phí và tiền thanh toán trước khi ghi sổ.'
  const ok =
    booked.length === rows.length &&
    rows.every((r) =>
      booked.some((e) =>
        [
          'line',
          'day',
          'kind',
          'symbol',
          'amount',
          'qty',
          'settlement',
          'fee',
          'net',
        ].every((k) => r[k] === e[k]),
      ),
    )
  return ok
    ? 'Đã đối chiếu khớp với sổ.'
    : 'Lệnh trong sổ khác báo cáo. Kiểm tra trước khi tiếp tục.'
}
function Trades({ rows }) {
  return (
    <>
      {' '}
      <h3>Giao dịch ngày {rows[0].day}</h3>
      <p>
        {rows.length} lệnh · Tiền ròng{' '}
        {money(
          rows.reduce((n, r) => n + (r.kind === 'buy' ? -r.net : r.net), 0),
        )}{' '}
        đ · Phí và thuế {money(rows.reduce((n, r) => n + r.fee, 0))} đ
      </p>
      {rows.map((r) => (
        <article key={r.line}>
          <b>
            {r.kind === 'buy' ? 'Mua' : 'Bán'} {r.symbol} · {money(r.qty)} ×{' '}
            {money(r.amount)} đ
          </b>
          <p>
            Giá trị {money(r.gross)} · Phí {money(r.commission)} · Thuế{' '}
            {money(r.tax)} · {r.kind === 'buy' ? 'Chi' : 'Thu'} {money(r.net)} đ
          </p>
          <p>Ngày thanh toán {r.settlement}</p>
        </article>
      ))}
    </>
  )
}

export function MailTrades({ message, csrf }) {
  const [rows, setRows] = useState(null)
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  async function preview() {
    setBusy(true)
    fail('')
    try {
      const text = await request(
        '/tcbs/' + encodeURIComponent(message.message_id),
        { method: 'POST', headers: { 'x-csrf-token': csrf } },
      )
      setRows(parseDaily(text, message))
    } catch (e) {
      fail(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="daily statement-extraction">
      <h3>TCBS Daily</h3>
      {rows ? (
        <>
          <Trades rows={rows} />
          <a
            className="button secondary"
            href="/financial?view=portfolio#daily"
          >
            Đối chiếu trong Danh mục
          </a>
        </>
      ) : (
        <button className="button primary" disabled={busy} onClick={preview}>
          {busy ? 'Đang đọc…' : 'Xem lệnh trong PDF'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
