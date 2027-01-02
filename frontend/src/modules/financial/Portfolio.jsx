import { encodeBackup, parseBackup, maxBytes } from './backup.js'
import {
  canUndo,
  currentClose,
  importClose,
  mergeCloses,
  transfer,
  settlement,
} from './reconcile.js'
import { AllocationPlan } from './Planning.jsx'
import { Help } from './Help.jsx'
import { Dialog } from './Dialog.jsx'
import React, { useState, useEffect, useMemo } from 'react'
import { checkManualTrade } from './tcbs.js'
import { confirmAdvances, valueLedger } from './ledger.js'
import './portfolio.css'
import { Fire } from './Fire.jsx'
import { Daily } from './Daily.jsx'
import { History } from './History.jsx'
import { historyRows } from './performance.js'
import { request } from './request.js'
import { capitalBreakdown, allocationDefaults } from './fireCapital.js'
import { defaults, goalState } from './goals.js'
import { Overview, Allocation } from './Overview.jsx'

const labels = {
  deposit: 'Nạp vốn',
  withdraw: 'Rút vốn',
  buy: 'Mua',
  sell: 'Bán',
  dividend: 'Cổ tức ròng đã nhận',
  split: 'Chia tách / gộp cổ phiếu',
  stockDividend: 'Cổ tức bằng cổ phiếu',
  rights: 'Thực hiện quyền mua',
}
const money = (n) => (n == null ? '—' : n.toLocaleString('vi-VN'))
const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  )

export function Portfolio({ page, tab }) {
  const [values, setValues] = useState(defaults)
  const [rules, setRules] = useState(allocationDefaults)
  const [useNav, toggle] = useState(true)
  const [external, setExternal] = useState({ bank: '', other: '', debt: '' })
  const [events, setEvents] = useState([])
  const [kind, setKind] = useState('deposit')
  const [error, setError] = useState('')
  const [marks, setMarks] = useState([])
  const snapshot = currentClose(events, marks)
  const [notice, notify] = useState('')
  const [db, setDb] = useState(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [storageError, storageFail] = useState('')
  const [reload, retry] = useState(0)
  useEffect(() => {
    if (!dirty) return
    const warn = (event) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const history = useMemo(() => {
    try {
      return { rows: historyRows(events, marks, today()) }
    } catch (e) {
      return { rows: [], invalid: e.message }
    }
  }, [events, marks])
  function loadMarks(next) {
    setMarks(next)
    setDirty(true)
  }
  function applyBook(book) {
    const {
      bank = '',
      other = '',
      debt = '',
      mode,
      includeMarket = 'yes',
      includeBank = 'yes',
      includeOther = 'no',
      reserve = '0',
      ...stored
    } = book.goals ?? {}
    setExternal({ bank, other, debt })
    setRules({ includeMarket, includeBank, includeOther, reserve })
    setValues({ ...defaults(), ...stored })
    toggle(mode !== 'simulation')
    setEvents(book.events)
    loadMarks(book.marks)
  }
  useEffect(() => {
    let active = true
    request('/history')
      .then(({ csrf, book }) => {
        if (!active) return
        valueLedger(book.events, null, today())
        historyRows(book.events, book.marks, today())
        applyBook(book)
        setDirty(false)
        setDb({
          csrf,
          revision: book.revision,
          hasSavedEvents: book.events.length > 0,
        })
      })
      .catch((e) => {
        if (active) storageFail(e.message)
      })
    return () => {
      active = false
    }
  }, [reload])
  const ask = (msg) => window.confirm(msg)
  const goals = {
    ...external,
    ...values,
    ...rules,
    mode: useNav ? 'personal' : 'simulation',
  }
  async function backup() {
    setError('')
    try {
      const json = await encodeBackup({ events, marks, goals }, today())
      const link = document.createElement('a')
      link.href = URL.createObjectURL(
        new Blob([json], { type: 'application/json' }),
      )
      link.download = 'personal-hub-' + today() + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    } catch (e) {
      setError(e.message)
    }
  }
  async function restore(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setError('')
    notify('')
    try {
      if (file.size > maxBytes) throw Error('Tệp vượt giới hạn 2 MiB.')
      const book = await parseBackup(await file.text(), today(), ask)
      if (!book.events.length && db.hasSavedEvents)
        throw Error('Không thể ghi đè bằng sổ trống.')
      if (
        !ask(
          'Thay toàn bộ sổ hiện tại, kể cả thay đổi chưa lưu, bằng ' +
            book.events.length +
            ' giao dịch, ' +
            book.marks.length +
            ' phiên giá, số dư và mục tiêu từ bản sao?',
        )
      )
        return
      applyBook(book)
      notify('Đã khôi phục bản nháp. Kiểm tra rồi bấm Lưu thay đổi.')
    } catch (e) {
      setError(e.message)
    }
  }
  async function save() {
    setSaving(true)
    storageFail('')
    try {
      const checked = confirmAdvances(events, today(), ask)
      const revision = await request('/history', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': db.csrf,
        },
        body: JSON.stringify({
          revision: db.revision,
          events: checked,
          marks,
          goals,
        }),
      })
      setEvents(checked)
      setDb({ ...db, revision, hasSavedEvents: events.length > 0 })
      setDirty(false)
    } catch (e) {
      storageFail(e.message)
    } finally {
      setSaving(false)
    }
  }
  const trade = ['buy', 'sell', 'rights'].includes(kind)
  const noncash = ['split', 'stockDividend'].includes(kind)
  const { rows, nav, cash, realized, income } = valueLedger(
    events,
    snapshot,
    today(),
  )
  const funds = settlement(events, today(), cash)
  function setBalances(next) {
    setExternal(next)
    setValues((old) => ({ ...old, balanceDay: today() }))
    setDirty(true)
  }
  function update(next, linked, undo = false, imported = false) {
    try {
      if (!next.length && db.hasSavedEvents)
        throw Error(
          'Không thể xóa hết giao dịch đã lưu. Hãy thay sổ bằng tệp đã chỉnh sửa.',
        )
      if (linked && !undo) checkManualTrade(events, linked, ask)
      const checked = confirmAdvances(next, today(), ask, imported)
      if (linked?.source === 'bank') {
        const balances = transfer(
          external,
          linked,
          rules.includeBank === 'yes' ? rules.reserve : 0,
          undo,
        )
        setBalances(balances)
      }
      setDirty(true)
      setEvents(checked)
      notify('')
      setError('')
      return true
    } catch (e) {
      setError(e.message)
      return false
    }
  }
  function add(e) {
    e.preventDefault()
    const form = e.currentTarget
    const data = Object.fromEntries(new FormData(form))
    const event = {
      day: data.day,
      kind,
      amount: noncash ? 0 : Number(data.amount),
      ...(kind === 'split' ? { before: Number(data.before) } : {}),
      symbol: data.symbol?.trim().toUpperCase(),
      qty: Number(data.qty || 0),
      fee: Number(data.fee || 0),
    }
    if (data.source === 'bank') event.source = 'bank'
    if (
      kind === 'withdraw' &&
      event.amount > settlement(events, event.day, cash).available
    ) {
      setError('Tiền bán TCBS còn chờ thanh toán. Kiểm tra tiền có thể rút.')
      return
    }
    if (
      trade &&
      event.amount < 1000 &&
      !window.confirm('Giá dưới 1.000 VND/cổ phiếu. Xác nhận đơn vị VND?')
    )
      return
    if (update([...events, event], event)) {
      for (const name of ['amount', 'qty', 'before', 'fee']) {
        const field = form.elements.namedItem(name)
        if (field) field.value = name === 'fee' ? '0' : ''
      }
      form.closest('dialog').close()
    }
  }
  async function read(e, ledger) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setError('')
    notify('')
    try {
      const data = JSON.parse(await file.text())
      if (ledger) {
        if (
          !Array.isArray(data) ||
          data.some(
            (r) =>
              !r ||
              typeof r !== 'object' ||
              typeof r.kind !== 'string' ||
              (r.symbol !== undefined && typeof r.symbol !== 'string'),
          )
        )
          throw Error()
        if (data.length === 0) throw Error()
        if (
          !events.length ||
          window.confirm('Thay sổ và bỏ các phiên giá của sổ cũ?')
        ) {
          // A standalone ledger never changes current bank balances.
          if (
            update(
              data.map((row) =>
                row.source === 'bank' ? { ...row, source: 'import' } : row,
              ),
              undefined,
              false,
              true,
            )
          ) {
            setMarks([])
            notify(
              'Đã mở sổ. Kiểm tra lại số dư ngân hàng và nạp giá trước khi lưu.',
            )
          }
        }
      } else {
        const mark = importClose(data, today(), null, (msg) =>
          window.confirm(msg),
        )
        const next = mergeCloses(events, marks, [mark], today(), (msg) =>
          window.confirm(msg),
        )
        if (!next) return
        const preview = historyRows(events, [mark], today())[0]
        const historical =
          mark.session < next.at(-1).session ||
          mark.session < events.at(-1)?.day
        if (
          !window.confirm(
            (historical ? 'Bổ sung lịch sử' : 'Chốt NAV') +
              ' ngày ' +
              mark.session +
              ' · ' +
              money(preview.nav) +
              ' đ?',
          )
        )
          return
        loadMarks(next)
        notify(
          (historical
            ? 'Đã bổ sung lịch sử. Giữ phiên hiện tại.'
            : 'Đã chốt NAV ' + mark.session + '.') +
            ' Bấm Lưu thay đổi để giữ phiên.',
        )
      }
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? 'Không đọc được tệp JSON.'
          : e.message || 'Sổ hoặc tệp giá không hợp lệ.',
      )
    }
  }
  const basis = capitalBreakdown(nav, external, rules)
  const goal = {
    ...goalState(values, useNav, basis.eligible, basis.debt),
    basis,
  }
  const isFire = page === 'fire'
  function change(fn) {
    return (value) => {
      setDirty(true)
      fn(value)
    }
  }
  if (!db)
    return page === 'mail' ? null : (
      <main className="workspace">
        {storageError ? (
          <>
            <p role="alert">{storageError}</p>
            <button
              className="button secondary"
              onClick={() => {
                storageFail('')
                retry(reload + 1)
              }}
            >
              Tải lại sổ
            </button>
          </>
        ) : (
          <p role="status">Đang đọc sổ…</p>
        )}
      </main>
    )
  return (
    <>
      {dirty && (
        <div className="save-banner">
          <span>{saving ? 'Đang lưu…' : 'Có thay đổi chưa lưu'}</span>
          <button
            className="button primary"
            disabled={
              saving ||
              !!history.invalid ||
              basis.reserveError ||
              Object.values(external).some(
                (v) => v !== '' && (!Number.isSafeInteger(+v) || +v < 0),
              )
            }
            onClick={save}
          >
            Lưu thay đổi
          </button>
          {history.invalid && (
            <a href="/financial?view=portfolio#perf">{history.invalid}</a>
          )}
          {storageError && <p role="alert">{storageError}</p>}
        </div>
      )}
      {page !== 'mail' &&
        rows.length > 0 &&
        (!snapshot || nav == null ? (
          <p role="alert">
            Thiếu giá cho{' '}
            {rows
              .filter((r) => r.value == null)
              .map((r) => r.symbol)
              .join(', ')}
            . Kiểm tra phiên NAV trước khi dùng số liệu.
          </p>
        ) : (
          Date.parse(today()) - Date.parse(snapshot.session) > 3 * 86400000 && (
            <p role="alert">
              Giá ngày {snapshot.session} đã quá 3 ngày lịch. NAV và dự phóng
              dùng danh mục có thể đã cũ.
            </p>
          )
        ))}
      <div inert={saving}>
        {page === 'overview' && (
          <Overview
            ledger={{ rows, nav, cash, realized, income }}
            events={events}
            session={snapshot?.session}
            external={external}
            goal={goal}
            history={history.rows}
            values={values}
            setExternal={setBalances}
          />
        )}
        <main
          hidden={page !== 'portfolio' && !isFire}
          className="workspace portfolio"
        >
          <header className="page-header">
            <h1>
              {isFire
                ? 'Mục tiêu FIRE'
                : tab === 'daily'
                ? 'TCBS Daily'
                : 'Danh mục đầu tư'}
              {isFire ? (
                <Help term="FIRE" />
              ) : tab === 'daily' ? (
                <Help term="TCBS Daily" />
              ) : null}
            </h1>
          </header>
          {!isFire && (
            <>
              {' '}
              <div className="balances">
                {Object.entries({
                  'Tiền mặt': cash,
                  'Lãi/lỗ đã chốt': realized,
                  'Cổ tức': income,
                  NAV: nav,
                }).map(([key, n]) => (
                  <div key={key}>
                    {key}
                    <Help term={key} />
                    <strong>{money(n)}</strong>
                  </div>
                ))}
              </div>
              {funds.pending.length > 0 && (
                <p role="status">
                  Tiền bán TCBS chờ về {money(funds.receivable)} đ · Có thể rút
                  ước tính {money(funds.available)} đ
                  {funds.advanced > 0 &&
                    ' · Đã dùng tiền chờ về ' + money(funds.advanced) + ' đ'}
                </p>
              )}
              {notice && <p role="status">{notice}</p>}
              {error && <p role="alert">{error}</p>}
            </>
          )}
          <div>
            {isFire && (
              <Fire
                goal={goal}
                values={values}
                set={change(setValues)}
                toggle={change(toggle)}
                rules={rules}
                setRules={change(setRules)}
                nav={nav}
                history={history.rows}
                events={events}
                currentDay={snapshot?.session ?? events.at(-1)?.day}
              />
            )}
            {page === 'portfolio' && tab === 'daily' && (
              <Daily events={events} update={update} />
            )}
            {page === 'portfolio' && tab !== 'daily' && (
              <>
                <div className="book-tools">
                  <Dialog title="Ghi giao dịch" buttonClass="button primary">
                    {error && <p role="alert">{error}</p>}
                    <form onSubmit={add}>
                      <label>
                        Ngày
                        <input
                          type="date"
                          name="day"
                          required
                          defaultValue={today()}
                          max={today()}
                        />
                      </label>
                      <label>
                        Loại
                        <select
                          value={kind}
                          onChange={(e) => setKind(e.target.value)}
                        >
                          {Object.entries(labels).map(([k, l]) => (
                            <option key={k} value={k}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </label>
                      {['deposit', 'withdraw'].includes(kind) && (
                        <label>
                          Đối ứng
                          <select
                            key={kind}
                            name="source"
                            required
                            defaultValue=""
                          >
                            <option value="" disabled>
                              Chọn nguồn tiền
                            </option>
                            <option value="bank">
                              {kind === 'deposit'
                                ? 'Từ ngân hàng · giảm số dư'
                                : 'Về ngân hàng · tăng số dư'}
                            </option>
                            <option value="external">
                              Tiền ngoài sổ hoặc đã cập nhật số dư
                            </option>
                          </select>
                        </label>
                      )}
                      {(trade || noncash || kind === 'dividend') && (
                        <label>
                          Mã
                          <input required name="symbol" maxLength={10} />
                        </label>
                      )}
                      {kind === 'split' && (
                        <label>
                          Số cổ phiếu trước chia tách
                          <input
                            type="number"
                            name="before"
                            min="1"
                            step="1"
                            required
                          />
                        </label>
                      )}
                      {noncash && (
                        <p>
                          Nhập số nguyên thực tế. Tổng giá vốn và tiền mặt giữ
                          nguyên. Ghi riêng tiền bán phần lẻ nếu có.
                        </p>
                      )}
                      {kind === 'rights' && (
                        <p>
                          Chỉ ghi quyền đã thực hiện. Giá mua và phí sẽ trừ vào
                          tiền mặt khi ghi tăng số cổ phiếu.
                        </p>
                      )}
                      {(trade || noncash) && (
                        <label>
                          {kind === 'split'
                            ? 'Tổng số cổ phiếu sau chia tách'
                            : kind === 'stockDividend'
                            ? 'Số cổ phiếu nhận thêm'
                            : 'Số cổ phiếu'}
                          <input
                            type="number"
                            required
                            name="qty"
                            min={kind === 'buy' ? 100 : 1}
                            step={kind === 'buy' ? 100 : 1}
                          />
                        </label>
                      )}
                      {!noncash && (
                        <label>
                          {trade ? 'Giá/CP' : 'Số tiền'}
                          <input type="number" required min="1" name="amount" />
                        </label>
                      )}
                      {trade && (
                        <label>
                          Tổng phí và thuế
                          <input
                            type="number"
                            name="fee"
                            required
                            min="0"
                            defaultValue="0"
                          />
                        </label>
                      )}
                      <button className="button primary">Ghi sổ</button>
                    </form>
                  </Dialog>
                  <Dialog title="Quản lý sổ và giá" trigger="Sổ và giá Omni">
                    {error && <p role="alert">{error}</p>}
                    <label>
                      Nạp giá Omni và chốt NAV (.json)
                      <input
                        type="file"
                        accept=".json"
                        onChange={(e) => read(e, false)}
                      />
                    </label>
                    {notice && <p role="status">{notice}</p>}
                    <h3>Sao lưu danh mục</h3>
                    <p>
                      Bao gồm giao dịch, giá, số dư và mục tiêu hiện tại. Tệp
                      riêng tư, không mã hóa.
                    </p>
                    <button
                      type="button"
                      className="button secondary"
                      onClick={backup}
                    >
                      Sao lưu danh mục
                    </button>
                    <label>
                      Khôi phục danh mục (.json)
                      <input type="file" accept=".json" onChange={restore} />
                    </label>
                    <h3>Chỉ giao dịch</h3>
                    <div className="ledger-actions">
                      <a
                        className="button secondary"
                        download="portfolio.json"
                        href={
                          'data:application/json;charset=utf-8,' +
                          encodeURIComponent(JSON.stringify(events))
                        }
                      >
                        Tải sổ riêng tư
                      </a>
                      <label>
                        Mở sổ (.json)
                        <input
                          type="file"
                          accept=".json"
                          onChange={(e) => read(e, true)}
                        />
                      </label>
                      <button
                        className="button secondary"
                        disabled={!canUndo(events, db.hasSavedEvents)}
                        onClick={() => {
                          const id = events.at(-1)?.messageId
                          if (!id)
                            update(events.slice(0, -1), events.at(-1), true)
                          else if (
                            window.confirm(
                              'Hoàn tác toàn bộ báo cáo TCBS cuối cùng?',
                            )
                          )
                            update(events.filter((r) => r.messageId !== id))
                        }}
                      >
                        {events.length > 0 &&
                        !canUndo(events, db.hasSavedEvents)
                          ? 'Không thể xóa dòng duy nhất đã lưu'
                          : events.at(-1)?.messageId
                          ? 'Hoàn tác báo cáo cuối'
                          : 'Hoàn tác dòng cuối'}
                      </button>
                    </div>
                  </Dialog>
                </div>
                {tab === 'perf' ? (
                  <>
                    {' '}
                    <History
                      goal={goal}
                      events={events}
                      marks={marks}
                      today={today()}
                      snapshot={snapshot}
                      rows={history.rows}
                      invalid={history.invalid}
                      onChange={loadMarks}
                    />
                  </>
                ) : (
                  <>
                    <AllocationPlan
                      values={values}
                      set={change(setValues)}
                      rows={rows}
                      nav={nav}
                      prices={snapshot?.prices}
                      cash={funds.available}
                    />
                    <Allocation
                      events={events}
                      ledger={{ rows, nav, cash, realized, income }}
                      external={external}
                    />
                    <section>
                      <h2>Vị thế · {snapshot?.session ?? 'Chưa nạp giá'}</h2>
                      <p>
                        Thiếu giá sẽ ẩn NAV. Chốt giá cùng ngày hoặc sau giao
                        dịch gần nhất.
                      </p>
                      {!rows.length ? (
                        <p>Chưa có vị thế mở.</p>
                      ) : (
                        <table>
                          <thead>
                            <tr>
                              <th>Mã</th>
                              <th>Số cổ phiếu</th>
                              <th>
                                Giá vốn/CP
                                <Help term="Giá vốn/CP" />
                              </th>
                              <th>Giá trị (VND)</th>
                              <th>
                                Lãi/lỗ mở
                                <Help term="Lãi/lỗ mở" />
                              </th>
                              <th>
                                % NAV
                                <Help term="% NAV" />
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((p) => (
                              <tr key={p.symbol}>
                                <td data-label="Mã">{p.symbol}</td>
                                <td data-label="Số cổ phiếu">{p.qty}</td>
                                <td data-label="Giá vốn/CP">
                                  <span className="position-label">
                                    Giá vốn/CP
                                    <Help term="Giá vốn/CP" />
                                  </span>
                                  {money(Math.round(p.cost / p.qty))}
                                </td>
                                <td data-label="Giá trị (VND)">
                                  {money(p.value)}
                                </td>
                                <td data-label="Lãi/lỗ mở">
                                  <span className="position-label">
                                    Lãi/lỗ mở
                                    <Help term="Lãi/lỗ mở" />
                                  </span>
                                  {p.value === null
                                    ? '—'
                                    : money(p.value - p.cost)}
                                </td>
                                <td data-label="% NAV">
                                  <span className="position-label">
                                    % NAV
                                    <Help term="% NAV" />
                                  </span>
                                  {nav
                                    ? ((100 * p.value) / nav).toLocaleString(
                                        'vi-VN',
                                        {
                                          minimumFractionDigits: 2,
                                          maximumFractionDigits: 2,
                                        },
                                      )
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </section>
                    <details className="fold">
                      <summary>Sổ giao dịch ({events.length})</summary>
                      <ol>
                        {events.map((r, i) => (
                          <li key={i}>
                            {r.day} · {r.source === 'tcbs' ? 'TCBS · ' : ''}
                            {labels[r.kind]}{' '}
                            {r.source === 'bank' ? '· chuyển nội bộ ' : ''}
                            {r.symbol}{' '}
                            {r.kind === 'split'
                              ? r.before + ' → ' + r.qty + ' CP'
                              : r.kind === 'stockDividend'
                              ? '+' + r.qty + ' CP'
                              : ['buy', 'sell', 'rights'].includes(r.kind)
                              ? r.qty +
                                ' × ' +
                                money(r.amount) +
                                ' · phí/thuế ' +
                                money(r.fee)
                              : money(r.amount)}
                            {r.advance > 0 &&
                              ' · Ứng trước ' + money(r.advance) + ' đ'}
                          </li>
                        ))}
                      </ol>
                    </details>
                  </>
                )}
              </>
            )}
          </div>
        </main>
      </div>
    </>
  )
}
