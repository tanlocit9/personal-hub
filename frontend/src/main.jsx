import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { Financial } from './modules/financial/Financial.jsx'
import { Portfolio } from './modules/financial/Portfolio.jsx'
import './style.css'

const pages = {
  overview: 'Tổng quan',
  mail: 'Thư tài chính',
  portfolio: 'Đầu tư',
  fire: 'Mục tiêu FIRE',
}
function route() {
  const view = new URLSearchParams(location.search).get('view')
  return {
    page: new URLSearchParams(location.search).has('oauth')
      ? 'mail'
      : view === 'portfolio' && location.hash === '#fire'
        ? 'fire'
        : Object.hasOwn(pages, view)
          ? view
          : 'overview',
    tab: ['#fire', '#daily', '#perf'].includes(location.hash)
      ? location.hash.slice(1)
      : 'ledger',
  }
}
function Hub() {
  const [{ page, tab }, setRoute] = useState(route)
  useEffect(() => {
    const back = () => {
      document.querySelectorAll('dialog[open]').forEach((d) => d.close())
      setRoute(route())
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])
  useEffect(() => {
    document.title =
      (page === 'overview'
        ? 'Tổng quan tài chính'
        : page === 'portfolio' && tab === 'daily'
          ? 'TCBS Daily'
          : pages[page]) + ' · Personal Hub'
  }, [page, tab])
  function go(href) {
    if (href === location.pathname + location.search + location.hash) return
    history.pushState(null, '', href)
    setRoute(route())
    window.scrollTo(0, 0)
  }
  function navigate(e) {
    const link = e.target.closest('a')
    if (
      !link ||
      link.target ||
      link.hasAttribute('download') ||
      link.origin !== location.origin ||
      link.pathname !== '/financial' ||
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    )
      return
    e.preventDefault()
    go(link.pathname + link.search + link.hash)
  }
  return (
    <div className="finance-shell" onClick={navigate}>
      <header className="topline">
        <div>
          <a className="brand" href="/financial">
            <span className="brand-mark" aria-hidden="true">
              P
            </span>
            Personal Hub
          </a>
          <nav className="finance-nav" aria-label="Tài chính">
            {[
              ['overview', 'Tổng quan'],
              ['portfolio', 'Đầu tư'],
              ['fire', 'FIRE'],
            ].map(([key, text]) => (
              <a
                key={key}
                aria-current={page === key ? 'page' : undefined}
                href={
                  key === 'overview' ? '/financial' : '/financial?view=' + key
                }
              >
                {text}
              </a>
            ))}
          </nav>
          <a href={page === 'mail' ? '/financial' : '/financial?view=mail'}>
            {page === 'mail' ? 'Tổng quan' : 'Thư tài chính'}
          </a>
        </div>
      </header>
      {page === 'mail' && <Financial />}
      <Portfolio
        page={page}
        tab={tab}
        setTab={(key) =>
          go('/financial?view=portfolio' + (key === 'ledger' ? '' : '#' + key))
        }
      />
    </div>
  )
}
createRoot(document.getElementById('root')).render(<Hub />)
