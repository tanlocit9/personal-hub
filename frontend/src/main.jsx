import { createRoot } from 'react-dom/client'
import { Financial } from './modules/financial/Financial.jsx'
import { Portfolio } from './modules/financial/Portfolio.jsx'
import './style.css'

const portfolio = new URLSearchParams(location.search).get('view') === 'portfolio'

if (portfolio) document.title = 'Danh mục đầu tư · Personal Hub'

function Hub() {
  return (
    <div className="hub">
      <aside className="sidebar">
        <a className="brand" href="/financial"><span className="brand-mark" aria-hidden="true">P</span>Personal Hub</a>
        <nav aria-label="Module">
          <a className="module-link" href="/financial" aria-current={portfolio ? undefined : "page"}>Tài chính</a>
          <a className="module-link" href="/financial?view=portfolio" aria-current={portfolio ? "page" : undefined}>Danh mục</a>
        </nav>
      </aside>
      {portfolio ? <Portfolio /> : <Financial />}
    </div>
  )
}

createRoot(document.getElementById('root')).render(<Hub />)
