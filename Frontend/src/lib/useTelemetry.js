import { useEffect, useState } from 'react'

// Hook: seed histori dari DB (biar grafik langsung terisi saat refresh),
// lalu buka koneksi SSE untuk data live.
export function useTelemetry(maxPoints = 60) {
  const [latest, setLatest] = useState(null)
  const [history, setHistory] = useState([])
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    let alive = true

    // 1) Seed: ambil N titik terakhir dari DB -> grafik langsung ada isinya
    fetch(`/api/history?limit=${maxPoints}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (!alive || !Array.isArray(rows) || rows.length === 0) return
        const chron = rows.slice().reverse() // DESC (baru->lama) jadi ASC (lama->baru)
        setHistory((prev) => {
          if (prev.length === 0) return chron.slice(-maxPoints)
          // kalau data live sudah masuk duluan, gabung tanpa dobel ts
          const seen = new Set(prev.map((p) => p.ts))
          return [...chron.filter((p) => !seen.has(p.ts)), ...prev].slice(-maxPoints)
        })
        setLatest((l) => l || chron[chron.length - 1])
      })
      .catch(() => {})

    // 2) Live: SSE push telemetry baru
    const es = new EventSource('/events')
    es.onopen = () => setConnected(true)
    es.onerror = () => setConnected(false)
    es.onmessage = (e) => {
      try {
        const d = JSON.parse(e.data)
        setLatest(d)
        setHistory((prev) => [...prev, d].slice(-maxPoints))
      } catch (err) {}
    }
    return () => { alive = false; es.close() }
  }, [maxPoints])

  return { latest, history, connected }
}

// Kirim perintah CUT/RESET ke backend (dipicu tombol).
export async function sendCommand(cmd) {
  const r = await fetch('/api/command', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cmd }),
  })
  return r.json()
}
