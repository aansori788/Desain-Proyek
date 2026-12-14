import { useState, useEffect } from 'react'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'
import Settings from './pages/Settings'
import History from './pages/History'
import * as Icon from './components/Icons'

export default function App() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState('beranda')
  const [sideOpen, setSideOpen] = useState(window.innerWidth > 768)

  useEffect(() => {
    fetch('/api/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => { setUser(u); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  const logout = () => {
    fetch('/api/logout', { method: 'POST' }).finally(() => { setUser(null); setPage('beranda') })
  }

  if (loading) return <div className="boot">Memuat…</div>
  if (!user) return <Login onLogin={setUser} />

  const isAdmin = user.role === 'Admin'
  const canControl = user.role === 'Admin' || user.role === 'Operator'
  const go = (p) => { setPage(p); if (window.innerWidth <= 768) setSideOpen(false) }

  return (
    <div className="app">
      <aside className={'sidebar' + (sideOpen ? '' : ' collapsed')}>
        <div className="brand">
          <div className="logo"><Icon.Activity size={22} /></div>
          <div className="brand-txt">
            <div className="name">G-2 Despro</div>
            <div className="tag">TEKNIK ELEKTRO</div>
          </div>
          <img src="/umj-logo.png" alt="UMJ" className="umj-logo-side" />
        </div>
        <button className={'nav-item' + (page === 'beranda' ? ' active' : '')} onClick={() => go('beranda')}>
          <Icon.Home /> <span>Beranda</span> {page === 'beranda' && <span className="nav-dot"></span>}
        </button>
        <button className={'nav-item' + (page === 'history' ? ' active' : '')} onClick={() => go('history')}>
          <Icon.Clock /> <span>Riwayat</span>
        </button>
        {isAdmin && (
          <button className={'nav-item' + (page === 'pengaturan' ? ' active' : '')} onClick={() => go('pengaturan')}>
            <Icon.Settings /> <span>Pengaturan</span>
          </button>
        )}
        <button className="nav-item" onClick={logout}>
          <Icon.LogOut /> <span>Keluar</span>
        </button>
      </aside>
      {sideOpen && <div className="sidebar-backdrop" onClick={() => setSideOpen(false)} />}

      <div className="main">
        <div className="topbar">
          <div className="tb-left">
            <button className="icon-btn" title="Tampilkan / sembunyikan sidebar" onClick={() => setSideOpen((v) => !v)}>
              <Icon.Menu />
            </button>
            <div className="crumb"><b>{page === 'beranda' ? 'Beranda' : page === 'history' ? 'Riwayat' : 'Pengaturan'}</b></div>
          </div>
          <div className="topbar-right">
            <span className="user"><span className="avatar">{user.name ? user.name[0] : '?'}</span> {user.name} · {user.role}</span>
          </div>
        </div>
        {page === 'beranda' ? <Dashboard canControl={canControl} /> : page === 'history' ? <History /> : <Settings />}
      </div>
    </div>
  )
}

function Placeholder() {
  return (
    <div className="content">
      <div className="page-label">ADMINISTRASI</div>
      <h1 className="title">Pengaturan</h1>
      <div className="subtitle">Manajemen akun & role dibuat di fase berikutnya.</div>
    </div>
  )
}
