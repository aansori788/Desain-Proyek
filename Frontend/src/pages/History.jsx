import { useState, useEffect } from 'react'

const COLS = [['no','No'],['ts','Waktu'],['v','V'],['i','I'],['p','P'],['f','F'],['pf','PF'],['e','E'],['ax','AX'],['ay','AY'],['az','AZ'],['rms','RMS'],['status','Status']]
const PRESETS = [['today','Hari ini'],['yesterday','Kemarin'],['week','Minggu ini'],['month','Bulan ini'],['custom','Rentang']]
const PAGE_SIZE = 25

function rangeFor(preset, from, to) {
  const now = new Date()
  const sod = (d) => { const x = new Date(d); x.setHours(0,0,0,0); return x }
  const eod = (d) => { const x = new Date(d); x.setHours(23,59,59,999); return x }
  if (preset === 'today') return [sod(now), now]
  if (preset === 'yesterday') { const y = new Date(now); y.setDate(y.getDate()-1); return [sod(y), eod(y)] }
  if (preset === 'week') { const w = new Date(now); const day = (w.getDay()+6)%7; w.setDate(w.getDate()-day); return [sod(w), now] }
  if (preset === 'month') { return [new Date(now.getFullYear(), now.getMonth(), 1), now] }
  if (preset === 'custom') return [from ? sod(new Date(from)) : null, to ? eod(new Date(to)) : null]
  return [null, null]
}
const fmtTime = (iso) => new Date(iso).toLocaleString('id-ID', { day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit' })
const fx = (v, d=2) => (typeof v === 'number' ? v.toFixed(d) : '-')

export default function History() {
  const [preset, setPreset] = useState('today')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')
  const [page, setPage] = useState(1)

  const load = () => {
    const [f, t] = rangeFor(preset, from, to)
    if (preset === 'custom' && (!f || !t)) { setRows([]); return }
    const p = new URLSearchParams({ limit: '2000' })
    if (f) p.set('from', f.toISOString())
    if (t) p.set('to', t.toISOString())
    setLoading(true); setErr('')
    fetch('/api/history?' + p.toString())
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Gagal memuat data'))))
      .then((d) => setRows(Array.isArray(d) ? d : []))
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false))
  }
  useEffect(() => { load() }, [preset])
  useEffect(() => { if (preset === 'custom' && from && to) load() }, [from, to])
  useEffect(() => { setPage(1) }, [rows])

  const exportCSV = () => {
    const header = ['No','Waktu','V','I','P','F','PF','E','AX','AY','AZ','RMS','Status']
    const lines = [header.join(',')]
    rows.forEach((r, i) => {
      const L = r.listrik || {}, G = r.getaran || {}
      lines.push([i+1, r.ts, L.v, L.i, L.p, L.f, L.pf, L.e, G.ax, G.ay, G.az, G.rms, r.status].join(','))
    })
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `telemetry_${preset}_${Date.now()}.csv`; a.click()
    URL.revokeObjectURL(url)
  }
  const pcls = (s) => 'hpill ' + (s === 'NORMAL' ? 'on' : s === 'WARNING' ? 'warn' : s === 'DANGER' ? 'danger' : 'broken')

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const startIdx = rows.length ? (page - 1) * PAGE_SIZE + 1 : 0
  const endIdx = Math.min(page * PAGE_SIZE, rows.length)

  return (
    <div className="content">
      <div className="page-label">ADMINISTRASI · RIWAYAT</div>
      <h1 className="title">Riwayat Telemetri</h1>
      <div className="subtitle">Data historis tersimpan dari sensor PZEM &amp; MPU6050</div>

      <div className="hist-bar">
        {PRESETS.map(([k, l]) => (
          <button key={k} className={'chip-btn' + (preset === k ? ' active' : '')} onClick={() => setPreset(k)}>{l}</button>
        ))}
        {preset === 'custom' && (
          <>
            <input type="date" className="date-in" value={from} onChange={(e) => setFrom(e.target.value)} />
            <span className="date-sep">—</span>
            <input type="date" className="date-in" value={to} onChange={(e) => setTo(e.target.value)} />
          </>
        )}
        <div className="hist-spacer" />
        <button className="btn-export" onClick={exportCSV} disabled={loading || !rows.length}>⬇ Export CSV</button>
      </div>

      {err && <div className="login-err" style={{ marginTop: 14 }}>{err}</div>}

      <div className="hist-card">
        <div className="hist-scroll">
          <table className="hist-table">
            <thead><tr>{COLS.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
            <tbody>
              {loading ? (
                Array.from({ length: PAGE_SIZE }).map((_, i) => (
                  <tr key={'sk' + i} className="sk-row">{COLS.map(([k]) => <td key={k}><span className="sk-bar" /></td>)}</tr>
                ))
              ) : pageRows.length ? (
                pageRows.map((r, i) => {
                  const gi = (page - 1) * PAGE_SIZE + i
                  const L = r.listrik || {}, G = r.getaran || {}
                  return (
                    <tr key={i}>
                      <td>{gi + 1}</td>
                      <td className="h-ts">{fmtTime(r.ts)}</td>
                      <td>{fx(L.v,1)}</td><td>{fx(L.i)}</td><td>{fx(L.p,0)}</td>
                      <td>{fx(L.f,1)}</td><td>{fx(L.pf)}</td><td>{fx(L.e)}</td>
                      <td>{fx(G.ax)}</td><td>{fx(G.ay)}</td><td>{fx(G.az)}</td>
                      <td className="h-rms">{fx(G.rms)}</td>
                      <td><span className={pcls(r.status)}>{r.status}</span></td>
                    </tr>
                  )
                })
              ) : (
                <tr><td colSpan="13" className="empty">Tidak ada data pada rentang ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="hist-foot">
          <span>{loading ? 'Memuat…' : rows.length ? `Menampilkan ${startIdx}–${endIdx} dari ${rows.length} data` : '0 data'}{rows.length >= 2000 ? ' (dibatasi 2000 terbaru)' : ''}</span>
          <div className="hist-pager">
            <button className="pg-btn" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={loading || page <= 1}>‹</button>
            <span className="pg-info">Hal {page} / {totalPages}</span>
            <button className="pg-btn" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={loading || page >= totalPages}>›</button>
          </div>
        </div>
      </div>
    </div>
  )
}
