# Dokumentasi Sistem — Design Project 2
## Sistem Monitoring & Proteksi Motor Listrik Berbasis IoT

**Device:** motor-01 · **Protokol:** MQTT · **Status:** firmware siap, menunggu bring-up hardware

---

## 1. Ringkasan

Sistem memantau kondisi motor listrik (parameter listrik via PZEM-004T + getaran via
MPU-6050) secara real-time dan memproteksi motor dengan memutus suplai (relay) saat
kondisi berbahaya. Data mengalir dari perangkat edge (ESP32) ke broker MQTT, diteruskan
ke backend, lalu ditampilkan di dashboard web. Operator dapat memutus/mereset motor
secara manual dari dashboard.

---

## 2. Arsitektur

```
   [ ESP32 ]                [ Broker MQTT ]          [ Backend Go ]         [ Dashboard Web ]
  PZEM-004T  --telemetry-->   Mosquitto   --sub-->  subscribe data  --SSE-->  tampil live
  MPU-6050   --status----->   (1883)      <--pub--  publish command          tombol Break/Reset
  Relay      <--command----              <--sub--                   <--HTTP-- POST /api/command
             --ack-------->              --sub-->   terima ack
```

- **ESP32** = otak proteksi (otonom). Menghitung status & auto-cut sendiri.
- **Broker** = kantor pos pesan (Mosquitto).
- **Backend (Go)** = relay data + jembatan web↔MQTT. TIDAK menghitung status.
- **Dashboard** = tampilan + tombol kontrol manual.

---

## 3. Kontrak Data (MQTT)

### Topik
| Topic | Arah | QoS | Retained |
|---|---|---|---|
| `motor/motor-01/telemetry` | ESP → cloud | 0 | false |
| `motor/motor-01/status` | ESP → cloud | 1 | true |
| `motor/motor-01/command` | cloud → ESP | 1 | false |
| `motor/motor-01/ack` | ESP → cloud | 1 | false |

### Payload telemetry
```json
{
  "device_id": "motor-01",
  "ts": "2026-12-08T10:00:00+07:00",
  "listrik": { "v":220.50, "i":1.80, "p":390.20, "f":50.00, "pf":0.98, "e":1.23 },
  "getaran": { "ax":0.01, "ay":-0.02, "az":1.00, "rms":0.05 },
  "status": "NORMAL"
}
```
Enum status: `NORMAL | WARNING | DANGER | BROKEN`.
Detail lengkap tiap field ada di dokumen "Kontrak Data Setup Embedded".

---

## 4. Logika Proteksi

Status ditentukan dari pembandingan nilai sensor ke threshold. **Dihitung di ESP32**
(single source of truth), bukan di backend — supaya proteksi tetap jalan walau internet mati.

| Status | Arti | Aksi |
|---|---|---|
| NORMAL | aman | motor jalan |
| WARNING | parameter naik, belum kritis | dashboard aktifkan tombol Break; keputusan manusia |
| DANGER | lewat ambang kritis | ESP **auto-cut** setelah debounce (N siklus berturut) |
| BROKEN | motor sudah terputus | tetap BROKEN sampai RESET manual |

Dua jalur pemutusan:
1. **Auto-cut (DANGER):** internal ESP, tanpa command, tanpa internet.
2. **Manual-cut (WARNING):** tombol web → backend publish command → ESP eksekusi.

---

## 5. Komponen & Status Pengerjaan

| Komponen | Lokasi | Status |
|---|---|---|
| Kontrak data | dokumen .docx | ✅ selesai |
| Broker MQTT (Mosquitto lokal) | localhost:1883 | ✅ jalan |
| Firmware ESP (WiFi + publish) | `Embedded/.../main.cpp` | ⚠️ dasar (dummy), belum ada sensor/proteksi |
| Simulator ESP (logika proteksi) | `Tools/simulator_esp32.py` | ✅ lengkap (stand-in hardware) |
| Backend (subscribe + command + SSE) | `Backend/main.go` | ✅ jalan |
| Dashboard web | `Backend/web/index.html` | ✅ jalan |
| Database (PostgreSQL) | — | ❌ ditunda (butuh VPS) |
| Deploy VPS | — | ❌ belum |

**Catatan:** logika proteksi (status, auto-cut, command) saat ini ada di
**simulator Python**, BELUM diport ke firmware ESP `main.cpp`. Simulator adalah
cetak biru yang akan diterjemahkan ke C++ saat hardware siap.

---

## 6. Cara Menjalankan (development, tanpa hardware)

Butuh 3 proses + broker. Pastikan Mosquitto hidup di `localhost:1883`.

```
# Terminal 1 — Backend (folder Backend)
go run .
# buka dashboard: http://localhost:8080

# Terminal 2 — Simulator ESP (folder Tools)
python simulator_esp32.py
```

- Dashboard menampilkan data live + status (warna berubah sesuai kondisi).
- Tombol **Break/Reset** di dashboard → publish command → simulator bereaksi.
- Alternatif uji command: Postman POST `http://localhost:8080/api/command` body `{"cmd":"CUT"}`.

Catatan `go run .`: tiap ubah kode `.go`, hentikan (Ctrl+C) lalu jalankan ulang
(auto-recompile). Jalankan dari folder Backend agar folder `web/` ketemu.

---

## 7. Catatan Penting (jujur)

- **Threshold getaran saat ini PLACEHOLDER** — nilai asli ditetapkan empiris setelah
  mengukur motor nyata. RMS berbasis percepatan (g), tidak bisa pakai ISO 10816 (mm/s) langsung.
- **Simulator = alat tes**, bukan komponen sistem final. Yang menjalankan logika di sistem
  asli adalah ESP32.
- **Broker lokal** hanya untuk dev. Produksi pindah ke VPS + autentikasi (username/password).
- **SSE** dipilih (bukan WebSocket) karena push data cukup satu arah & tanpa dependency.
- Status & threshold hidup di ESP (fail-safe). Backend hanya meneruskan.

---

## 8. Langkah Selanjutnya

1. Port logika proteksi dari simulator ke firmware ESP (`main.cpp`) — bertahap, saat hardware siap.
2. Integrasi sensor nyata (MPU-6050 I2C, PZEM-004T UART) + kalibrasi threshold.
3. Setup VPS: Mosquitto + backend + PostgreSQL + auth.
4. Simpan telemetry ke database untuk histori/analisis.
5. Uji keselamatan kelistrikan + rig pemicu fault.

---
*Dokumen ini dokumentasi pengembangan, diperbarui seiring progres.*

---

## 7. Implementasi Firmware ESP32

**Lokasi:** `Embedded/Firmware/` (PlatformIO, board `esp32dev`). Entry: `src/main.cpp`.

**Library** (`platformio.ini`): PubSubClient, ArduinoJson, PZEM004Tv30, MPU6050, LiquidCrystal_I2C.

**Pinout:**

| Fungsi | Pin ESP32 | Catatan |
|---|---|---|
| Relay (cut) | GPIO27 | active-LOW, HIGH=OFF; di-set HIGH paling awal (fail-safe) |
| PZEM TX→ESP | GPIO16 (RX2) | lewat divider R1 1k / R2 2.2k (5V→3.3V) |
| PZEM RX←ESP | GPIO17 (TX2) | UART2, 9600 |
| MPU + LCD | GPIO21 (SDA) / GPIO22 (SCL) | satu bus I2C, 100kHz; VCC 3.3V |

**Format payload** — sudah match kontrak Bab 3 (nested):
- telemetry: `{device_id, ts, listrik{v,i,p,f,pf,e}, getaran{ax,ay,az,rms}, status}`
- status (retained): `{device_id, ts, status}`
- command diterima: `{"cmd":"START","cmd_id":"..."}` atau plain `START`
- ack: `{cmd_id, cmd, result, status, ts}`

**State machine** (port dari simulator):
- `STOPPED` (MATI) → `STARTING` (~6 dtk, arus di-blank/inrush) → `RUNNING`
- `evaluate_health` = worst-of tegangan/arus/getaran; DANGER saat RUNNING → **auto-cut** (tripped)
- latch `tripped` (BROKEN) tetap sampai RESET; **interlock**: START diblok saat tripped
- re-subscribe command tiap reconnect (fix bug RESET hilang setelah DC)

**Kalibrasi (WAJIB):** `RMS_WARN`/`RMS_DANGER` masih placeholder (0.15 / 0.30 g) — ukur baseline getaran motor nyata dulu, lalu set di atasnya.

**Prosedur bring-up:** lihat `Embedded/CHECKLIST_BRINGUP.md` (uji sisi kendali dulu tanpa AC, sisi 220V paling terakhir dengan pengawasan).
