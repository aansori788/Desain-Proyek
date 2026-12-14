// Mini-chart: nilai parameter (sumbu Y) terhadap waktu (sumbu X).
// Ada label min/max di Y dan jam di X supaya jelas "apa dengan apa".
function fmtTime(ts) {
  if (!ts || typeof ts !== 'string') return ''
  return ts.length >= 16 ? ts.slice(11, 16) : ts // ambil "HH:MM" dari ISO ts
}

export default function Sparkline({ series, times, color = '#0e7a54', fill = false, decimals = 2 }) {
  const pts = (series || []).filter((n) => typeof n === 'number')
  const hasData = pts.length >= 2
  const min = hasData ? Math.min(...pts) : 0
  const max = hasData ? Math.max(...pts) : 1
  const range = max - min || 1
  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * 100
    const y = 100 - ((v - min) / range) * 94 - 3
    return [x, y]
  })
  const line = coords.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')
  const area = hasData ? line + ' L 100 100 L 0 100 Z' : ''
  const t0 = times && times.length ? fmtTime(times[0]) : ''
  const t1 = times && times.length ? fmtTime(times[times.length - 1]) : ''

  return (
    <div className="chart">
      <div className="chart-plot">
        <span className="y-lab y-max">{hasData ? max.toFixed(decimals) : ''}</span>
        <span className="y-lab y-min">{hasData ? min.toFixed(decimals) : ''}</span>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <line x1="0" y1="50" x2="100" y2="50" stroke="#e6eae8" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          {fill && hasData && <path d={area} fill={color} opacity="0.13" />}
          {hasData && <path d={line} fill="none" stroke={color} strokeWidth="1.8" vectorEffect="non-scaling-stroke" />}
        </svg>
      </div>
      <div className="x-axis"><span>{t0}</span><span className="x-hint">waktu →</span><span>{t1}</span></div>
    </div>
  )
}
