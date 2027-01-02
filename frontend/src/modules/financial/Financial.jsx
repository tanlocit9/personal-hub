import { Upcoming } from './Upcoming.jsx'
import { Dialog } from './Dialog.jsx'
import { MailTrades } from './Daily.jsx'
import { useEffect, useRef, useState } from 'react'

import { request } from './request.js'
const dateTime = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
})

function formatDate(value) {
  return Number.isFinite(value) && Math.abs(value) <= 8.64e15 ? dateTime.format(value) : '—'
}

function mailTypes(message) {
  return [...new Set(message.labels.map(label => label.mail_type))]
}

function MailDetail({ csrf, message, banks, typeNames, revision, onClose }) {
  const [result, setResult] = useState(null)
  const heading = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    request('/mail/' + encodeURIComponent(message.message_id), { signal: controller.signal })
      .then(data => setResult({ data }))
      .catch(error => {
        if (error.name !== 'AbortError') setResult({ error: error.message })
      })
    return () => controller.abort()
  }, [message.message_id, revision])

  useEffect(() => {
    heading.current?.focus()
  }, [message.message_id])

  return (
    <section className="panel detail" aria-labelledby="mail-subject">
      <div className="detail-top">
        <h2 id="mail-subject" ref={heading} tabIndex={-1}>{message.subject || '(Không có tiêu đề)'}</h2>
        <button className="button quiet" onClick={onClose}>Đóng</button>
      </div>
      <dl className="message-meta">
        <div><dt>Từ</dt><dd>{message.sender || '—'}</dd></div>
        <div><dt>Ngày nhận</dt><dd>{formatDate(message.received_at)}</dd></div>
        <div><dt>Nhãn Gmail</dt><dd>{message.labels.map(label => label.name).join(', ') || '—'}</dd></div>
        <div><dt>Ngân hàng</dt><dd>{banks[message.bank_key] || message.bank_key || 'Chưa nhận diện'}</dd></div>
        <div><dt>Loại thư</dt><dd>{mailTypes(message).map(type => typeNames.get(type) || type).join(', ') || '—'}</dd></div>
      </dl>
      {!result && <p role="status">Đang tải nội dung…</p>}
      {result?.error && <p className="error" role="alert">{result.error}</p>}
      {result?.data && <>
        {mailTypes(message).includes('tcbs_daily') && <MailTrades message={message} csrf={csrf} />}
        <StatementExtraction result={result.data.extraction} />
        <pre className="body-text">{result.data.body_text.trim() || 'Email này không có nội dung văn bản.'}</pre>
        {result.data.attachments.length > 0 && (
          <section className="attachments">
            <h3>Tệp đính kèm</h3>
            <ul>
              {result.data.attachments.map((item, index) => (
                <li key={index}>{item.filename || item.mime_type || 'Tệp chưa có tên'}</li>
              ))}
            </ul>
          </section>
        )}
      </>}
    </section>
  )
}

const amount = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })

function StatementExtraction({ result }) {
  if (!result) return null
  return (
    <section className="statement-extraction" aria-label="Số liệu trích xuất">
      <h3>Số liệu trích xuất</h3>
      {result.fields ? (
        <dl className="message-meta">
          <div><dt>Ngày sao kê</dt><dd>{result.fields.cycle}</dd></div>
          <div><dt>Đến hạn</dt><dd>{result.fields.due}</dd></div>
          <div><dt>Dư nợ</dt><dd>{amount.format(result.fields.total)}</dd></div>
          <div><dt>Tối thiểu</dt><dd>{result.fields.minimum == null ? '—' : amount.format(result.fields.minimum)}</dd></div>
        </dl>
      ) : (
        <p>{result.status === 'unsupported' ? 'Chưa có parser cho ngân hàng này.' : `Cần xem lại. ${result.reason}`}</p>
      )}
    </section>
  )
}

export function Financial() {
  const [view, setView] = useState(null)
  const [offset, setOffset] = useState(0)
  const [filters, setFilters] = useState({ label: '', bank: '', mail_type: '' })
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState(null)
  const [pending, setPending] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const focusReturn = useRef(null)

  useEffect(() => {
    const oauth = new URLSearchParams(location.search).get('oauth')
    if (oauth === 'connected') setNotice('Đã kết nối Gmail.')
    if (oauth === 'wrong-mailbox') setActionError('Thư mục dữ liệu đã gắn với một tài khoản Gmail khác. Hãy chọn lại tài khoản cũ hoặc dùng thư mục dữ liệu riêng.')
    if (oauth === 'failed') setActionError('Kết nối Gmail thất bại. Vui lòng thử lại.')
    if (oauth) history.replaceState(null, '', '/financial?view=mail')
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const query = new URLSearchParams({ offset: String(offset) })
    for (const [name, value] of Object.entries(filters)) {
      if (value) query.set(name, value)
    }
    request(`/mail?${query}`, { signal: controller.signal })
      .then(data => {
        setView({ ...data, offset, filters })
        setLoadError('')
      })
      .catch(error => {
        if (error.name !== 'AbortError') setLoadError(error.message)
      })
    return () => controller.abort()
  }, [offset, filters, revision])

  useEffect(() => {
    const timer = setInterval(() => setRevision(value => value + 1), 30_000)
    return () => clearInterval(timer)
  }, [])

  function closeMail() {
    setSelected(null)
    focusReturn.current?.focus()
  }

  async function action(kind) {
    setPending(kind)
    setActionError('')
    setNotice('')
    try {
      const data = await request(kind === 'sync' ? '/mail/sync' : '/gmail/connect', {
        method: 'POST',
        headers: { 'x-csrf-token': view.csrf },
      })
      if (kind === 'connect') {
        location.assign(data.url)
        return
      }
      const extractCount = data.extraction?.extracted ?? 0
      setNotice(`Đã lưu hoặc cập nhật ${data.saved} email. Đã trích xuất số liệu từ ${extractCount} thư.`)
      const problems = []
      if (data.label_errors.length) {
        problems.push(data.label_errors.map(issue => `${issue.item}: ${issue.error}`).join(' · '))
      }
      if (data.message_errors.length) {
        problems.push(`${data.message_errors.length} email gặp lỗi khi tải hoặc đọc nội dung.`)
      }
      if (data.extraction_error) problems.push(data.extraction_error)
      if (problems.length) setActionError(problems.join(' '))
      setSelected(null)
      setOffset(0)
    } catch (error) {
      setActionError(error.message)
    } finally {
      setPending(null)
      setRevision(value => value + 1)
    }
  }

  function changePage(next) {
    setSelected(null)
    setOffset(next)
  }

  function changeFilter(name, value) {
    setLoadError('')
    setFilters(current => ({ ...current, [name]: value }))
    changePage(0)
  }

  const loadingPage = !view || view.offset !== offset || view.filters !== filters
  const labelNames = new Map(view?.labels.map(item => [item.key, item.name]))
  const bankNames = new Map(Object.entries(view?.banks ?? {}))
  const typeNames = new Map()
  for (const item of view?.labels ?? []) {
    if (item.mail_type_name || !typeNames.has(item.mail_type)) {
      typeNames.set(item.mail_type, item.mail_type_name || item.mail_type)
    }
  }
  const unclassifiedOnly = filters.bank === '_unclassified'
  const activeFilters = Object.values(filters).some(Boolean)
  const selectedMessage = !loadingPage && view.messages.find(message => message.message_id === selected)
  const connected = view?.connection === 'connected'
  const connectionText = !view ? 'Đang đọc cấu hình' : connected ? 'Gmail đã kết nối'
    : view.connection === 'reconnect' ? 'Gmail cần kết nối lại' : 'Gmail chưa kết nối'

  return (
    <main className="workspace">
      <header className="page-header">
        <div><h1>Thư tài chính</h1><p>Đồng bộ và xem thư Gmail đã lưu.</p></div>
<Dialog title="Kết nối và đồng bộ Gmail" trigger="Đồng bộ Gmail">
        <button className="button primary" onClick={() => action('sync')}
          disabled={!connected || Boolean(pending) || Boolean(view?.config_error)}>
          {pending === 'sync' ? 'Đang đồng bộ…' : 'Đồng bộ Gmail'}
        </button>


      <section className="panel connection" aria-label="Kết nối Gmail">
        <div>
          <div className="connection-line"><span className={connected ? 'dot online' : 'dot'} />{connectionText}</div>
          {view?.labels.length > 0 && <div className="caption">{view.labels.length} nhãn được đồng bộ</div>}
        </div>
        <button className="button secondary" onClick={() => action('connect')} disabled={!view || Boolean(pending)}>
          {pending === 'connect' ? 'Đang kết nối…' : connected ? 'Kết nối lại' : 'Kết nối Gmail'}
        </button>
      </section>

{notice && <p role="status">{notice}</p>}
 {(actionError || view?.config_error) && <p role="alert">{actionError || view.config_error}</p>}
 </Dialog></header>
      <Upcoming revision={revision} />
      {notice && <p className="notice" role="status">{notice}</p>}
      {(actionError || view?.config_error) && <p className="error" role="alert">{actionError || view.config_error}</p>}

      <div className={selectedMessage ? 'inbox split' : 'inbox'}>
        <section className="panel list" aria-labelledby="inbox-heading">
          <div className="list-heading">
            <h2 id="inbox-heading">Hộp thư</h2>
            {view && <>
              <div className="inbox-filters">
                <MailFilter name="label" title="Nhãn Gmail" options={labelNames} value={filters.label} onChange={changeFilter} />
                <MailFilter name="bank" title="Ngân hàng" options={bankNames}
                  value={unclassifiedOnly ? '' : filters.bank} onChange={changeFilter} />
                <MailFilter name="mail_type" title="Loại thư" options={typeNames} value={filters.mail_type} onChange={changeFilter} />
              </div>
              <label className="inbox-unclassified">
                <input type="checkbox" checked={unclassifiedOnly}
                  onChange={event => changeFilter('bank', event.target.checked ? '_unclassified' : '')} />
                Chỉ hiện thư chưa nhận diện ngân hàng
              </label>
            </>}
          </div>
          {loadError ? <div className="inbox-state">
            <p role="alert">{loadError}</p>
            <button className="button secondary" onClick={() => setRevision(value => value + 1)}>Thử lại</button>
          </div> : loadingPage ? <p className="inbox-state" role="status">Đang tải…</p> : view.messages.length === 0 ? (
            <div className="inbox-state">
              <strong>{activeFilters ? 'Không có email khớp bộ lọc' : 'Chưa có email đã lưu'}</strong>
              {!activeFilters && <p>{connected ? 'Bấm Đồng bộ Gmail để đọc thư từ các nhãn đã cấu hình.' : 'Kết nối Gmail để bắt đầu đồng bộ.'}</p>}
            </div>
          ) : (
            <ul className="mail-list">
              {view.messages.map(message => (
                <li key={message.message_id}>
                  <button className="mail-row" aria-pressed={selectedMessage?.message_id === message.message_id}
                    onClick={event => {
                      focusReturn.current = event.currentTarget
                      setSelected(message.message_id)
                    }}>
                    <span className="mail-copy">
                      <strong>{message.subject || '(Không có tiêu đề)'}</strong>
                      <span>{message.sender || 'Không rõ người gửi'}</span>
                      {message.labels.length > 0 && <span>{message.labels.map(item => item.name).join(', ')}</span>}
                      <span className="mail-tags">
                        <span className={message.bank_key ? 'bank-tag' : 'type-tag'}>
                          {view.banks[message.bank_key] || message.bank_key || 'Chưa nhận diện'}
                        </span>
                        {mailTypes(message).map(type => <span key={type} className="type-tag">{typeNames.get(type) || type}</span>)}
                      </span>
                    </span>
                    <span className="mail-data">
                      <span>{formatDate(message.received_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!loadingPage && !loadError && (offset > 0 || view.more) && (
            <nav className="pagination" aria-label="Trang hộp thư">
              <button className="button secondary" disabled={offset === 0}
                onClick={() => changePage(Math.max(0, offset - view.page_size))}>Trang trước</button>
              <button className="button secondary" disabled={!view.more}
                onClick={() => changePage(offset + view.page_size)}>Trang sau</button>
            </nav>
          )}
        </section>
        {selectedMessage && <MailDetail csrf={view.csrf} key={selectedMessage.message_id} message={selectedMessage} banks={view.banks}
          typeNames={typeNames} revision={revision} onClose={closeMail} />}
      </div>
    </main>
  )
}

function MailFilter({ name, title, options, value, onChange }) {
  return (
    <label>
      {title}
      <select className="inbox-filter" value={value} onChange={event => onChange(name, event.target.value)}>
        <option value="">Tất cả</option>
        {value && !options.has(value) && <option value={value}>{value}</option>}
        {[...options].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
  )
}
