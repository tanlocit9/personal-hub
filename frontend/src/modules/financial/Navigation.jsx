import { Hint } from './Help.jsx'
import { useEffect, useRef, useState } from 'react'

const storageKey = 'financial.sidebar.compact'
const childIcons = {
  perf: 'M3 20h18 M5 16v-5 M12 16V4 M19 16V8',
  daily: 'M5 2h10l4 4v16H5z M14 2v5h5 M9 11h6 M9 15h6',
}
const items = [
  [
    'overview',
    'Tổng quan',
    'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  ],
  ['portfolio', 'Đầu tư', 'M3 3v18h18 M7 15l5-6 4 3 5-8 M16 4h5v5'],
  ['perf', 'Hiệu suất và NAV'],
  ['daily', 'TCBS Daily'],
  [
    'fire',
    'FIRE',
    'M21 12a9 9 0 1 1-9-9 M17 12a5 5 0 1 1-5-5 M12 12l8-8 M17 7V3l3-2v3h3l-2 3z',
  ],
  ['mail', 'Thư tài chính', 'M3 5h18v14H3z M3 6l9 7 9-7'],
]
function Icon({ path }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  )
}

export function Navigation({ page, tab }) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === 'yes'
    } catch {
      return false
    }
  })
  function toggle() {
    setCollapsed(!collapsed)
    try {
      localStorage.setItem(storageKey, collapsed ? 'no' : 'yes')
    } catch {
      // Storage may be disabled. Keep the layout for this session.
    }
  }
  const drawer = useRef(null)
  const [small, setSmall] = useState(
    () => window.matchMedia('(max-width: 860px)').matches,
  )
  useEffect(() => {
    const media = window.matchMedia('(max-width: 860px)')
    const update = () => setSmall(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  const compact = !small && collapsed
  const toggleLabel = compact ? 'Mở rộng menu' : 'Thu gọn menu'
  const current =
    page === 'portfolio' && ['daily', 'perf'].includes(tab) ? tab : page
  const [expanded, setExpanded] = useState(true)
  useEffect(() => {
    if (current === 'perf' || current === 'daily') setExpanded(true)
  }, [current])
  function link([key, label, path]) {
    const item = (
      <a
        key={key}
        aria-label={label}
        className={path ? 'nav-main' : 'nav-child'}
        aria-current={current === key ? 'page' : undefined}
        href={
          key === 'overview'
            ? '/financial'
            : '/financial?view=' + (path ? key : 'portfolio#' + key)
        }
      >
        {path || compact ? (
          <Icon path={path || childIcons[key]} />
        ) : (
          <span aria-hidden="true" />
        )}
        {!compact && label}
      </a>
    )
    return compact ? (
      <Hint side key={key} text={label}>
        {item}
      </Hint>
    ) : (
      item
    )
  }
  const [home, invest, perf, daily, fire, mail] = items
  const brand = (
    <a className="brand" href="/financial">
      <span className="brand-mark" aria-hidden="true">
        P
      </span>
      Personal Hub
    </a>
  )
  const menu = (
    <div
      className="nav-inner"
      onClick={(e) => {
        if (e.target.closest('a')) drawer.current?.close()
      }}
    >
      <div className="nav-brand">
        {!compact && brand}
        {!small && (
          <button
            type="button"
            aria-label={toggleLabel}
            title={toggleLabel}
            aria-expanded={!collapsed}
            aria-controls="financial-menu"
            onClick={toggle}
          >
            <Icon
              path={
                'M3 4h18v16H3z M9 4v16 ' +
                (compact ? 'M13 9l3 3-3 3' : 'M17 9l-3 3 3 3')
              }
            />
          </button>
        )}
        {small && (
          <button aria-label="Đóng menu" onClick={() => drawer.current.close()}>
            <Icon path="M5 5l14 14M5 19L19 5" />
          </button>
        )}
      </div>
      <nav id="financial-menu" aria-label="Tài chính" className="finance-nav">
        {compact ? (
          items.map(link)
        ) : (
          <>
            {link(home)}
            <div
              className="nav-parent"
              data-selected={!expanded && page === 'portfolio'}
            >
              {link(invest)}
              <button
                type="button"
                aria-controls="investment-links"
                aria-expanded={expanded}
                aria-label={expanded ? 'Thu gọn nhóm Đầu tư' : 'Mở nhóm Đầu tư'}
                onClick={() => setExpanded(!expanded)}
              >
                <Icon path={expanded ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
              </button>
            </div>
            <div id="investment-links" hidden={!expanded}>
              {link(perf)}
              {link(daily)}
            </div>
            {link(fire)}
            {link(mail)}
          </>
        )}
      </nav>
    </div>
  )
  return small ? (
    <>
      <header className="mobile-bar">
        <button
          aria-haspopup="dialog"
          aria-label="Mở menu"
          onClick={() => drawer.current.showModal()}
        >
          <Icon path="M3 5h18M3 12h18M3 19h18" />
        </button>
        {brand}
      </header>
      <dialog
        className="nav-drawer"
        ref={drawer}
        aria-label="Menu tài chính"
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close()
        }}
      >
        {menu}
      </dialog>
    </>
  ) : (
    <aside className="finance-side" data-compact={compact}>
      {menu}
    </aside>
  )
}
