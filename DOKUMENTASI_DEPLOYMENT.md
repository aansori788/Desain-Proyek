# Dokumentasi Teknis & Deployment — G-2 Despro
## Sistem Monitoring & Proteksi Motor Listrik Berbasis IoT

Dokumen ini mencakup: arsitektur (low-level → server → user), setup VPS,
setup Mosquitto, deployment backend, data dictionary (kontrak MQTT), dan
API HTTP. Disusun dari kode aktual per 2026-12-10.

---

## 1. Arsitektur Sistem (low-level → server → user)

```
[ LOW-LEVEL / EDGE ]          [ TRANSPORT ]        [ SERVER (VPS) ]              [ USER ]
                                                   <VPS_IP>
 ESP32  (nanti)                                    ┌───────────────────────┐
  ├─ PZEM-004T (UART)  ──publish──►  MQTT   ──────► │ Mosquitto :1883       │
  ├─ MPU6050   (I2C)                (topik   subscribe│  (broker, auth)       │
  └─ Relay (proteksi)              motor/...)        └──────────┬────────────┘
                                                               │ subscribe telemetry/status/ack
 Simulator Python                                   ┌──────────▼────────────┐
 (stand-in ESP, skrg)  ──publish──►                │ Backend Go :8080      │
                                                    │  - subscribe MQTT     │
                        ◄─publish command──────────│  - publish command    │
                                                    │  - HTTP API + auth    │
                                                    │  - SSE /events (push) │
                                                    │  - serve dist/ (web)  │
                                                    └──────────┬────────────┘
                                                               │ HTTP + SSE
                                                    ┌──────────▼────────────┐
                                                    │ React dashboard (SPA) │◄──browser──► USER
                                                    │  EventSource + fetch  │            (HP/laptop)
                                                    └───────────────────────┘
```

**Alur data (telemetry):** ESP/Simulator → publish ke `motor/motor-01/telemetry`
→ Mosquitto → Backend Go (subscribe) → broadcast via SSE → browser update live.

**Alur kontrol (command):** User klik tombol (web) → `POST /api/command` → Backend
publish ke `motor/motor-01/command` → ESP/Simulator (subscribe) → eksekusi + kirim `ack`.

**Prinsip proteksi:** logika status & auto-cut dihitung di EDGE (ESP/simulator),
BUKAN di server — supaya fail-safe (tetap jalan walau jaringan/server putus).
Server hanya merelay & menampilkan; web hanya untuk cut manual saat WARNING.

---

## 2. Setup VPS

| Item | Nilai |
|------|-------|
| Provider | SumoPod (reseller Tencent Cloud, region Jakarta) |
| IP publik | <VPS_IP> |
| Spek | 2 vCPU / 4 GB RAM / 60 GB SSD |
| OS | Ubuntu Server 24.04 LTS |
| User login | `ubuntu` (akses via SSH) |
| Firewall cloud | SumoPod: Allow All (0.0.0.0/0) |
| Firewall box | ufw: izinkan 22, 8080, 1883 |

### Langkah setup awal
```bash
ssh ubuntu@<VPS_IP>
sudo apt update && sudo apt upgrade -y

# firewall (izinkan port SEBELUM enable biar SSH tidak terputus)
sudo ufw allow 22
sudo ufw allow 8080
sudo ufw allow 1883
sudo ufw --force enable
```

Port yang dipakai: **22** (SSH), **8080** (dashboard + API HTTP), **1883** (MQTT).

---

## 3. Setup Mosquitto (MQTT Broker)

```bash
sudo apt install -y mosquitto mosquitto-clients

# buat user broker + password
sudo mosquitto_passwd -c /etc/mosquitto/passwd espdevice

# config: wajib auth, no anonymous
sudo tee /etc/mosquitto/conf.d/despro.conf > /dev/null <<'CONF'
listener 1883
allow_anonymous false
password_file /etc/mosquitto/passwd
CONF

# izin file password agar bisa dibaca daemon mosquitto
sudo chown mosquitto: /etc/mosquitto/passwd
sudo chmod 640 /etc/mosquitto/passwd

sudo systemctl restart mosquitto
```

**Catatan:** JANGAN set `persistence`/`persistence_location` di despro.conf —
sudah ada di `/etc/mosquitto/mosquitto.conf` default, kalau dobel error "Duplicate".

**Kredensial broker:** user `espdevice`. Semua yang connect (backend, simulator,
ESP32) wajib pakai username+password ini.

### Tes broker
```bash
mosquitto_sub -h localhost -t 'test/hello' -u espdevice -P 'PASSWORD' -v
# diam (menunggu) = sukses ; "not authorised" = password salah
```

---

## 4. Deployment Backend (Go) + Frontend

Backend di-build sebagai binary Linux (cross-compile dari laptop), frontend
di-build jadi folder `dist/` statis yang di-serve oleh backend. Keduanya di VPS
diletakkan di `/home/ubuntu/despro/`.

### Build (di laptop)
```powershell
# Frontend -> dist/
cd Frontend ; npm run build

# Backend -> binary Linux
cd Backend ; go mod tidy
$env:GOOS="linux"; $env:GOARCH="amd64"
go build -o despro-backend .
```

### Kirim ke VPS
```powershell
ssh ubuntu@<VPS_IP> "mkdir -p ~/despro"
scp despro-backend ubuntu@<VPS_IP>:~/despro/
scp -r dist ubuntu@<VPS_IP>:~/despro/
```

### systemd service (nyala 24/7, auto-restart + auto-boot)
File: `/etc/systemd/system/despro-backend.service`
```ini
[Unit]
Description=Despro Motor Monitoring Backend (Go)
After=network.target mosquitto.service
Wants=mosquitto.service

[Service]
Type=simple
User=ubuntu
WorkingDirectory=/home/ubuntu/despro
ExecStart=/home/ubuntu/despro/despro-backend
Restart=on-failure
RestartSec=3
Environment="PORT=8080"
Environment="MQTT_BROKER=tcp://localhost:1883"
Environment="MQTT_USER=espdevice"
Environment="MQTT_PASS=<password-broker>"
Environment="STATIC_DIR=/home/ubuntu/despro/dist"

[Install]
WantedBy=multi-user.target
```
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now despro-backend
sudo systemctl status despro-backend --no-pager
```

**Environment variable backend** (dibaca saat start):

| Var | Default | Fungsi |
|-----|---------|--------|
| `PORT` | 8080 | port HTTP server |
| `MQTT_BROKER` | tcp://localhost:1883 | alamat broker MQTT |
| `MQTT_USER` | (kosong) | username broker |
| `MQTT_PASS` | (kosong) | password broker |
| `STATIC_DIR` | web | folder file statis yang di-serve (dist/ di VPS) |

Lokal (tanpa env) = localhost + anonymous + folder `web` → dev tetap jalan.

### Update / redeploy frontend
```powershell
# laptop
cd Frontend ; npm run build
# VPS: hapus dist lama dulu (hindari nested dist/dist)
ssh ubuntu@<VPS_IP> "rm -rf ~/despro/dist"
# laptop
scp -r dist ubuntu@<VPS_IP>:~/despro/
# backend TIDAK perlu restart (file statis dibaca live). Hard-refresh browser.
```

---

## 5. Data Dictionary — Kontrak MQTT

### Topik
| Topik | Arah | QoS | Keterangan |
|-------|------|-----|------------|
| `motor/motor-01/telemetry` | ESP → Backend | 0 | data sensor periodik (tiap 2 dtk) |
| `motor/motor-01/status`    | ESP → Backend | 1 | perubahan status motor |
| `motor/motor-01/command`   | Backend → ESP | 1 | perintah CUT / RESET |
| `motor/motor-01/ack`       | ESP → Backend | 1 | konfirmasi atas command |

### Payload `telemetry` (JSON)
```json
{
  "device_id": "motor-01",
  "ts": "2026-12-10T01:11:55+07:00",
  "listrik": { "v": 219.3, "i": 0.0, "p": 0, "f": 49.9, "pf": 0.00, "e": 1.23 },
  "getaran": { "ax": 0.00, "ay": 0.00, "az": 1.00, "rms": 0.05 },
  "status": "NORMAL"
}
```

| Field | Tipe | Satuan | Keterangan |
|-------|------|--------|------------|
| device_id | string | — | ID perangkat (motor-01) |
| ts | string | ISO-8601 (+07:00) | timestamp |
| listrik.v | float | Volt | tegangan (PZEM) |
| listrik.i | float | Ampere | arus (PZEM) |
| listrik.p | float | Watt | daya aktif (PZEM) |
| listrik.f | float | Hz | frekuensi (PZEM) |
| listrik.pf | float | — | faktor daya 0–1 (PZEM) |
| listrik.e | float | kWh | energi aktif (PZEM) |
| getaran.ax/ay/az | float | g | percepatan per sumbu (MPU6050) |
| getaran.rms | float | g | RMS getaran — dasar proteksi |
| status | string (enum) | — | NORMAL \| WARNING \| DANGER \| BROKEN |

### Payload `status`
```json
{ "device_id": "motor-01", "ts": "...", "status": "DANGER" }
```

### Payload `command`
```json
{ "cmd_id": "1796833823-01", "cmd": "CUT", "source": "web_manual", "ts": "..." }
```
| Field | Tipe | Keterangan |
|-------|------|------------|
| cmd_id | string | ID unik (unix-seq) |
| cmd | string | `CUT` (putus) \| `RESET` |
| source | string | asal perintah (web_manual) |

### Payload `ack`
```json
{ "cmd_id": "...", "cmd": "CUT", "result": "OK", "status": "BROKEN", "ts": "..." }
```

**Status enum:**
- `NORMAL` — semua parameter aman
- `WARNING` — getaran RMS ≥ 0.15 g (ambang placeholder) → butuh perhatian, bisa cut manual
- `DANGER` — RMS ≥ 0.30 g (ambang placeholder) → auto-cut setelah 3 siklus berturut
- `BROKEN` — relay terputus, motor mati, perlu RESET manual

---

## 6. API HTTP (Backend Go, port 8080)

Autentikasi: **cookie session** (`despro_session`, HttpOnly, berlaku 8 jam).
Password di-hash **bcrypt**. Role: `Admin` | `Operator` | `Viewer`.

| Endpoint | Method | Role | Body / Keterangan |
|----------|--------|------|-------------------|
| `/api/login` | POST | publik | `{"email","password"}` → set cookie, balikin user |
| `/api/logout` | POST | login | hapus session |
| `/api/me` | GET | login | user yang sedang login |
| `/api/command` | POST | Admin, Operator | `{"cmd":"CUT"\|"RESET"}` → publish ke MQTT |
| `/api/users` | GET | Admin | daftar akun |
| `/api/users/create` | POST | Admin | `{"email","name","role","password","active"}` |
| `/api/users/update` | POST | Admin | sama; `password` opsional (kosong=tidak diubah) |
| `/api/users/delete` | POST | Admin | `{"email"}` |
| `/api/history` | GET | Admin/Operator/Viewer | `?limit=N` (maks 5000) → histori telemetry dari Postgres |
| `/events` | GET (SSE) | publik | stream telemetry live (text/event-stream) |
| `/` (dan path lain) | GET | publik | file statis dashboard (SPA, fallback index.html) |

**Response user** (login/me): `{"email","name","role","active"}`.

**Kode status:** 200 OK, 400 body invalid, 401 belum login / kredensial salah,
403 role tidak diizinkan, 404 akun tidak ada, 409 email sudah terdaftar.

### Akun seed awal (ganti password sebelum produksi)
| Email | Password | Role | Status |
|-------|----------|------|--------|
| admin@despro.test | admin123 | Admin | aktif |
| nadia@despro.test | operator123 | Operator | aktif |
| raka@despro.test | viewer123 | Viewer | aktif |
| siti@despro.test | viewer123 | Viewer | nonaktif |

Akun disimpan di `users.json` (persist, tahan restart). Session masih in-memory
(login ulang kalau backend restart).

### Role → izin UI
| Fitur | Admin | Operator | Viewer |
|-------|:-----:|:--------:|:------:|
| Lihat dashboard | ✓ | ✓ | ✓ |
| Tombol kontrol (Break/Reset) | ✓ | ✓ | ✗ (disembunyikan) |
| Menu Pengaturan / kelola akun | ✓ | ✗ | ✗ |

---

## 7. Arsitektur Web (detail server → user)

**Backend (Go, satu binary):**
- MQTT client (paho.mqtt.golang) subscribe telemetry/status/ack, publish command.
- SSE Hub: tiap telemetry masuk → broadcast ke semua browser yang terhubung di `/events`.
- HTTP server: API (di atas) + serve `dist/` (SPA).
- Auth: cookie session + bcrypt + middleware `requireRole`.

**Frontend (React + Vite, SPA):**
- `useTelemetry` hook: buka `EventSource('/events')`, simpan buffer histori (60 titik),
  sediakan `sendCommand` (POST /api/command).
- Chart: SVG sparkline buatan sendiri (tanpa library chart).
- Role-gating: fetch `/api/me` saat load → sembunyikan/tampilkan menu & tombol sesuai role.
- Responsive: sidebar jadi drawer overlay di mobile, grid menumpuk.

**Komunikasi real-time:** SSE (Server-Sent Events) — satu arah server→browser,
ringan, pakai HTTP biasa (bukan WebSocket), cocok untuk push telemetry.

---

## 8. Catatan Penting (jujur)

- **RMS di simulator = angka dummy** (belum dihitung dari ax/ay/az). Firmware ESP32
  harus hitung RMS dari MPU6050 over window + buang komponen gravitasi (az≈1g).
- **Ambang 0.15/0.30 g = placeholder**, perlu kalibrasi motor nyata.
- **Hardening (roadmap):** batasi firewall cloud ke port yang dipakai; migrasi SSH password -> key; ganti semua password seed default sebelum produksi.
  Untuk produksi: perketat firewall, pakai SSH key, ganti password.
- **Belum HTTPS** — akses via http://IP:8080. Opsional: domain + Caddy (Let's Encrypt).
- **Postgres aktif** — histori telemetry disimpan di tabel `telemetry` (DB `despro`). Akun masih di users.json.
  Catatan TZ: server VPS zona CST (+08), data +07 (WIB) — nilai instant tetap benar (timestamptz).
