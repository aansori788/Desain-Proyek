import { useState } from 'react'
import * as Icon from '../components/Icons'

function LoginChart() {
  const W = 560, H = 200, n = 56
  const mk = (amp, freq, phase, off) =>
    Array.from({ length: n }, (_, i) => {
      const x = (i / (n - 1)) * W
      const y = off + amp * Math.sin(i * freq + phase) + amp * 0.4 * Math.sin(i * freq * 2.3 + phase)
      return [x, y]
    })
  const toPath = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')
  const g = mk(46, 0.42, 0, 85)
  const p = mk(32, 0.32, 1.6, 135)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="login-chart-svg" preserveAspectRatio="none">
      {[0.25, 0.5, 0.75].map((f, i) => (
        <line key={i} x1="0" y1={H * f} x2={W} y2={H * f} stroke="#ffffff14" strokeWidth="1" />
      ))}
      <path d={toPath(g)} fill="none" stroke="#3ddc97" strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
      <path d={toPath(p)} fill="none" stroke="#9f8fe0" strokeWidth="2.4" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: pass }),
    })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.text()).trim() || 'Gagal masuk')
        return r.json()
      })
      .then((u) => onLogin(u))
      .catch((e) => setErr(e.message))
      .finally(() => setBusy(false))
  }

  return (
    <div className="login-wrap">
      <div className="login-left">
        <div className="login-head">
          <div className="brand">
            <div className="logo"><Icon.Activity size={22} /></div>
            <div className="brand-txt">
              <div className="name">G-2 Despro</div>
              <div className="tag">TEKNIK ELEKTRO</div>
            </div>
          </div>
          <img src="/umj-logo.png" alt="Universitas Muhammadiyah Jakarta" className="umj-logo" />
        </div>

        <div style={{ marginTop: 'auto' }}>
          <h1 className="login-hero">Monitoring, Proteksi, dan Kontrol</h1>
          <p className="login-lead">Pantau parameter listrik dan getaran serta kelola proteksi motor dari satu dashboard.</p>
          <div className="login-preview">
            <div className="pv-head"><span>TELEMETRI MOTOR</span></div>
            <LoginChart />
            <div className="pv-legend">
              <span><span className="pv-dot" style={{ background: '#3ddc97' }}></span>PZEM · Parameter listrik</span>
              <span><span className="pv-dot" style={{ background: '#9f8fe0' }}></span>MPU6050 · Getaran</span>
            </div>
          </div>
        </div>
        <div className="login-foot">TEKNIK ELEKTRO</div>
      </div>

      <div className="login-right">
        <form className="login-card" onSubmit={submit}>
          <h2 className="login-title">Masuk ke G-2 Despro</h2>
          {err && <div className="login-err">{err}</div>}
          <div className="field">
            <label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@despro.test" required />
          </div>
          <div className="field">
            <label>Kata sandi</label>
            <div className="pass-wrap">
              <input type={show ? 'text' : 'password'} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Masukkan kata sandi" required />
              <button type="button" className="pass-toggle" onClick={() => setShow((v) => !v)}>{show ? 'Sembunyikan' : 'Lihat'}</button>
            </div>
          </div>
          <button className="btn-login" type="submit" disabled={busy}>{busy ? 'Memproses…' : 'Masuk →'}</button>
          <div className="login-hint">Butuh akses? Hubungi admin.</div>
        </form>
      </div>
    </div>
  )
}
