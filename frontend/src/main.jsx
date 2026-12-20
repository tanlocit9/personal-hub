import { createRoot } from 'react-dom/client'
import { Financial } from './modules/financial/Financial.jsx'
import './style.css'

function Hub() {
  return (
    <div className="hub">
      <aside className="sidebar">
        <a className="brand" href="/financial"><span className="brand-mark" aria-hidden="true">P</span>Personal Hub</a>
        <nav aria-label="Module">
          <a className="module-link" href="/financial" aria-current="page"><i aria-hidden="true" />Tài chính</a>
        </nav>
      </aside>
      <Financial />
    </div>
  )
}

createRoot(document.getElementById('root')).render(<Hub />)
