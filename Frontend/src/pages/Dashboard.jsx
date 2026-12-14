import { useTelemetry, sendCommand } from '../lib/useTelemetry'
import Sparkline from '../components/Sparkline'
import * as Icon from '../components/Icons'

const STATUS_TEXT = {
  MATI: 'Motor mati. Tekan Start untuk menyalakan.',
  STARTING: 'Motor starting (inrush). Proteksi arus menunggu.',
  NORMAL: 'Motor beroperasi dalam kondisi normal.',
  WARNING: 'Parameter mendekati ambang. Perlu perhatian.',
  DANGER: 'Parameter melewati ambang bahaya.',
  BROKEN: 'Motor terputus (trip). Perlu reset manual.',
}

// --- Rentang normal per-parameter (PLACEHOLDER - ganti dengan nilai hasil ukur) ---
// nLo..nHi = normal (hijau) · wLo..wHi = warning (kuning) · di luar = danger (merah)
const RANGES = {
  v:  { nLo: 185, nHi: 255, wLo: 180, wHi: 260 },
  i:  { nLo: 0,    nHi: 3.0, wLo: 0,  wHi: 4.0 },
  p:  { nLo: 0,    nHi: 500, wLo: 0,  wHi: 600 },
  f:  { nLo: 49.5, nHi: 50.5, wLo: 49, wHi: 51 },
  pf: { nLo: 0.85, nHi: 1.01, wLo: 0.7, wHi: 1.01 },
  ax: { nLo: -0.1, nHi: 0.1, wLo: -0.2, wHi: 0.2 },
  ay: { nLo: -0.1, nHi: 0.1, wLo: -0.2, wHi: 0.2 },
  az: { nLo: 0.9,  nHi: 1.1, wLo: 0.8, wHi: 1.2 },
  rms: { nLo: 0, nHi: 0.15, wLo: 0, wHi: 0.30 },
}
const ST_COLOR = { normal: '#0e7a54', warning: '#d9930a', danger: '#dc2626' }

function evalStatus(v, r) {
  if (typeof v !== 'number' || !r) return 'normal'
  if (v >= r.nLo && v <= r.nHi) return 'normal'
  if (v >= r.wLo && v <= r.wHi) return 'warning'
  return 'danger'
}

function Legend() {
  return (
    <div className="chart-legend">
      <span><span className="dot" style={{ background: ST_COLOR.normal }}></span>Normal</span>
      <span><span className="dot" style={{ background: ST_COLOR.warning }}></span>Warning</span>
      <span><span className="dot" style={{ background: ST_COLOR.danger }}></span>Danger</span>
    </div>
  )
}

function Metric({ label, value, unit, series, times, decimals, status, skeleton }) {
  if (skeleton) return (
    <div className="metric st-normal">
      <div className="top"><span className="ml">{label}</span><span className="sk-bar sk-val" /></div>
      <div className="sk-bar sk-chart" />
    </div>
  )
  return (
    <div className={'metric st-' + status}>
      <div className="top">
        <span className="ml">{label}</span>
        <span><span className="mv">{value}</span><span className="mu">{unit}</span></span>
      </div>
      <Sparkline series={series} times={times} color={ST_COLOR[status]} decimals={decimals} />
    </div>
  )
}

function Vib({ label, value, series, times, status, skeleton }) {
  if (skeleton) return (
    <div className="vib st-normal">
      <div className="top"><span className="ml">{label}</span><span className="sk-bar sk-val" /></div>
      <div className="sk-bar sk-chart" />
    </div>
  )
  return (
    <div className={'vib st-' + status}>
      <div className="top">
        <span className="ml">{label}</span>
        <span><span className="mv">{value}</span><span className="mu">g</span></span>
      </div>
      <Sparkline series={series} times={times} color={ST_COLOR[status]} fill decimals={2} />
    </div>
  )
}

export default function Dashboard({ canControl }) {
  const { latest, history, connected } = useTelemetry()
  const L = latest ? latest.listrik : {}
  const G = latest ? latest.getaran : {}
  const status = latest ? latest.status : 'MATI'
  const fx = (n, d = 2) => (typeof n === 'number' ? n.toFixed(d) : '–')
  const t = history.map((h) => h.ts)
  const ser = (sel) => history.map(sel)
  const broken = status === 'BROKEN'
  const onCmd = (cmd) => sendCommand(cmd).catch(() => {})

  return (
    <div className="content">
      <div className="head-row">
        <div>
          <div className="page-label">MONITORING MOTOR LISTRIK</div>
          <h1 className="title">Motor Induksi 01</h1>
        </div>
        <span className="chip"><Icon.Clock /> {new Date().toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} WIB</span>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <div className="ht">
              <div className="card-ic green"><Icon.Zap /></div>
              <div><div className="card-title">Parameter listrik</div><div className="card-sub">Nilai terhadap waktu · Sensor PZEM</div></div>
            </div>
            <span className="badge">{connected ? 'LIVE' : 'OFFLINE'}</span>
          </div>
          <Legend />
          <div className="metric-grid">
            <Metric label="Tegangan" value={fx(L.v, 1)} unit="V" series={ser((h) => h.listrik.v)} times={t} decimals={1} status={evalStatus(L.v, RANGES.v)} skeleton={!latest} />
            <Metric label="Arus" value={fx(L.i)} unit="A" series={ser((h) => h.listrik.i)} times={t} decimals={2} status={evalStatus(L.i, RANGES.i)} skeleton={!latest} />
            <Metric label="Daya aktif" value={fx(L.p, 0)} unit="W" series={ser((h) => h.listrik.p)} times={t} decimals={0} status={evalStatus(L.p, RANGES.p)} skeleton={!latest} />
            <Metric label="Frekuensi" value={fx(L.f, 1)} unit="Hz" series={ser((h) => h.listrik.f)} times={t} decimals={1} status={evalStatus(L.f, RANGES.f)} skeleton={!latest} />
            <Metric label="Energi aktif" value={fx(L.e)} unit="kWh" series={ser((h) => h.listrik.e)} times={t} decimals={2} status="normal" skeleton={!latest} />
            <Metric label="Faktor daya" value={fx(L.pf)} unit="PF" series={ser((h) => h.listrik.pf)} times={t} decimals={2} status={evalStatus(L.pf, RANGES.pf)} skeleton={!latest} />
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="ht">
              <div className="card-ic green"><Icon.Shield /></div>
              <div><div className="card-title">Kontrol &amp; proteksi</div><div className="card-sub">Status dan tindakan motor</div></div>
            </div>
          </div>
          <div className={'status-box status-' + (latest ? status : 'normal')}>
            <div className="stl">STATUS MOTOR</div>
            {latest ? (<>
            <div className="stv"><span className="dot" style={{ background: 'currentColor' }}></span>{status}</div>
            <div className="stn">{STATUS_TEXT[status] || ''}</div>
            </>) : (<>
            <div className="sk-bar" style={{ width: '150px', height: '24px', marginTop: '4px' }} />
            <div className="sk-bar" style={{ width: '190px', height: '12px', marginTop: '10px' }} />
            </>)}
          </div>
          <div className="sec-label">TINGKAT STATUS</div>
          <div className="legend">
            <span className="lg"><span className="dot" style={{ background: 'var(--norm)' }}></span>Normal</span>
            <span className="lg"><span className="dot" style={{ background: 'var(--warn)' }}></span>Warning</span>
            <span className="lg"><span className="dot" style={{ background: 'var(--dang)' }}></span>Danger</span>
            <span className="lg"><span className="dot" style={{ background: 'var(--brok)' }}></span>Broken</span>
          </div>
          <div className="sec-label">KONTROL MOTOR</div>
          {canControl ? (
            <>
              <div className="actions actions-3">
                <button className="btn btn-start" onClick={() => onCmd('START')} disabled={status !== 'MATI'}>Start</button>
                <button className="btn btn-cut" onClick={() => onCmd('CUT')} disabled={status === 'MATI' || status === 'BROKEN'}>Break</button>
                <button className="btn btn-reset" onClick={() => onCmd('RESET')} disabled={status !== 'BROKEN'}>Reset</button>
              </div>
              <div className="ctrl-note">Start menyalakan motor · Break memutus · Reset melepas kunci setelah trip (tidak menyalakan).</div>
            </>
          ) : (
            <div className="ctrl-note">Role Viewer hanya dapat memantau. Kontrol motor tidak tersedia.</div>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head">
          <div className="ht">
            <div className="card-ic purple"><Icon.Activity /></div>
            <div><div className="card-title">Getaran motor</div><div className="card-sub">Akselerasi (g) terhadap waktu · Sensor MPU6050</div></div>
          </div>
          <span className="badge">{connected ? 'LIVE' : 'OFFLINE'}</span>
        </div>
        <Legend />
        {(() => {
          if (!latest) return (<div className="rms-hero" style={{ borderColor: 'var(--line)' }}><div><div className="rms-label">RMS Getaran <span className="rms-sub">· dasar proteksi auto-cut</span></div><span className="sk-bar" style={{ width: '90px', height: '28px', marginTop: '6px', display: 'block' }} /></div><span className="sk-bar" style={{ width: '70px', height: '22px' }} /></div>)
          const rs = evalStatus(G.rms, RANGES.rms)
          const c = ST_COLOR[rs]
          const lbl = rs === 'normal' ? 'NORMAL' : rs === 'warning' ? 'WARNING' : 'DANGER'
          return (
            <div className="rms-hero" style={{ borderColor: c }}>
              <div>
                <div className="rms-label">RMS Getaran <span className="rms-sub">· dasar proteksi auto-cut</span></div>
                <div className="rms-val" style={{ color: c }}>{fx(G.rms)} <span className="rms-unit">g</span></div>
              </div>
              <div className="rms-right">
                <span className="rms-pill" style={{ background: c }}>{lbl}</span>
                <div className="rms-thr">WARNING ≥ 0.15 · DANGER ≥ 0.30 g</div>
              </div>
            </div>
          )
        })()}
        <div className="vib-grid">
          <Vib label="AX (sumbu X)" value={fx(G.ax)} series={ser((h) => h.getaran.ax)} times={t} status={evalStatus(G.ax, RANGES.ax)} skeleton={!latest} />
          <Vib label="AY (sumbu Y)" value={fx(G.ay)} series={ser((h) => h.getaran.ay)} times={t} status={evalStatus(G.ay, RANGES.ay)} skeleton={!latest} />
          <Vib label="AZ (sumbu Z)" value={fx(G.az)} series={ser((h) => h.getaran.az)} times={t} status={evalStatus(G.az, RANGES.az)} skeleton={!latest} />
        </div>
      </div>

      <div className="foot-note">
        <span>Zona waktu: WIB</span>
      </div>
    </div>
  )
}
