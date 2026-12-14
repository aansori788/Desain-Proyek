# IoT Electric Motor Monitoring & Protection System

Real-time monitoring and **autonomous protection** for a 1-phase electric motor, built on an ESP32 edge device with an MQTT → Go → React pipeline. The edge device makes its own trip decisions, so the motor stays protected even with no internet.

> Academic capstone (Design Project 2, Electrical Engineering — Universitas Muhammadiyah Jakarta), engineered as a production-shaped full-stack IoT system: firmware, backend, web dashboard, and electrical design.

![CI](https://github.com/aansori788/Desain-Proyek/actions/workflows/ci.yml/badge.svg)
![License](https://img.shields.io/badge/license-MIT-blue)

---

## 🇬🇧 Overview

The system reads a motor's **electrical parameters** (voltage, current, power, frequency, power factor, energy via PZEM-004T) and **vibration** (MPU-6050), evaluates health against thresholds **on the ESP32 itself**, and cuts supply through a relay/contactor when a dangerous condition persists. Telemetry flows ESP32 → Mosquitto (MQTT) → Go backend → React dashboard; operators can manually break/reset the motor from the web.

**Design principle — the edge owns protection.** All trip logic lives on the ESP32 (single source of truth). The backend only relays data and bridges web ↔ MQTT; it never decides safety. If the network or dashboard dies, protection still works.

## 🇮🇩 Ringkasan

Sistem memantau parameter listrik (PZEM-004T) dan getaran (MPU-6050) sebuah motor secara real-time, menghitung status bahaya **langsung di ESP32**, dan memutus suplai lewat relay/kontaktor saat kondisi berbahaya bertahan. Data mengalir ESP32 → Mosquitto → backend Go → dashboard React. Logika proteksi sepenuhnya di ESP32 agar tetap jalan walau internet mati — backend hanya meneruskan data, bukan mengambil keputusan keselamatan.

---

## Architecture

```mermaid
flowchart LR
  subgraph EDGE["Edge device (ESP32)"]
    S1["PZEM-004T<br/>V, I, P, F, PF, E"] --> ESP["ESP32<br/>protection logic<br/>state machine"]
    S2["MPU-6050<br/>vibration RMS"] --> ESP
    ESP --> R["Relay → contactor"]
    ESP --> LCD["LCD2004 I2C"]
  end
  ESP -- "telemetry / status / ack" --> B[("Mosquitto<br/>MQTT 1883")]
  B -- "command" --> ESP
  B <--> GO["Go backend<br/>bridge · auth · store"]
  GO -- "SSE / REST" --> WEB["React dashboard"]
  WEB -- "POST /api/command" --> GO
```

---

## Key engineering features

- **Offline-first protection** — health evaluation and auto-cut run entirely on the ESP32; no cloud dependency for safety.
- **State machine with inrush handling** — `STOPPED → STARTING → RUNNING`; overcurrent is blanked during the ~6 s start window so motor inrush (5–7× nominal) doesn't false-trip.
- **Debounced auto-cut** — a DANGER state must persist for N consecutive cycles before tripping, filtering transient spikes.
- **Fail-safe relay** — driven OFF at boot before anything else; `BROKEN` state latches until a manual reset; `START` is interlocked while tripped.
- **Two cut paths** — automatic (DANGER, no human/network needed) and manual (WARNING → operator presses Break on the web).
- **Robust MQTT contract** — nested telemetry payload, retained status topic, command/ack with **re-subscribe on every reconnect** (fixes commands lost after a disconnect).
- **Real-time dashboard** — live push over Server-Sent Events; role-based auth (Admin / Operator / Viewer) with bcrypt-hashed, persisted accounts.

---

## Tech stack

| Layer | Stack |
|---|---|
| **Firmware** | C++ (Arduino framework), PlatformIO, ESP32 (`esp32dev`) · PubSubClient, ArduinoJson v7, PZEM004Tv30, MPU6050, LiquidCrystal_I2C |
| **Broker** | Eclipse Mosquitto (MQTT, port 1883, authenticated) |
| **Backend** | Go 1.25 · paho.mqtt.golang, lib/pq (PostgreSQL), x/crypto (bcrypt) · SSE + REST |
| **Frontend** | React 18 + Vite 6 |
| **Infra** | Ubuntu VPS, systemd service |
| **Hardware** | ESP32, PZEM-004T v3.0, MPU-6050 (GY-521), relay module → contactor, LCD2004 I2C |

---

## MQTT data contract

| Topic | Direction | QoS | Retained |
|---|---|---|---|
| `motor/<device>/telemetry` | ESP → cloud | 0 | false |
| `motor/<device>/status` | ESP → cloud | 1 | true |
| `motor/<device>/command` | cloud → ESP | 1 | false |
| `motor/<device>/ack` | ESP → cloud | 1 | false |

Telemetry payload (nested):

```json
{
  "device_id": "motor-01",
  "ts": "2026-12-08T10:00:00+07:00",
  "listrik": { "v": 220.5, "i": 1.8, "p": 390.2, "f": 50.0, "pf": 0.98, "e": 1.23 },
  "getaran": { "ax": 0.01, "ay": -0.02, "az": 1.0, "rms": 0.05 },
  "status": "NORMAL"
}
```

Status enum: `NORMAL · WARNING · DANGER · BROKEN`.

---

## Repository structure

```
Embedded/Firmware/   ESP32 firmware (PlatformIO) — main.cpp + I2C test sketches
Backend/             Go service: MQTT bridge, REST/SSE API, auth
Frontend/            React + Vite dashboard
Electrical/          Wiring references, pinout, bring-up checklist
Deploy/              systemd unit + deployment notes
Tools/               ESP simulator (Python) for hardware-less testing
```

---

## Running locally

> Secrets are **not** committed. Copy the example files and fill in your own values first.

**1. Firmware** (PlatformIO)
```bash
cd Embedded/Firmware
cp include/secrets.example.h include/secrets.h   # then edit with your WiFi + broker
pio run -e esp32dev -t upload
```

**2. Backend** (Go) — needs Mosquitto on `localhost:1883`
```bash
cd Backend
cp .env.example .env            # set MQTT user/pass if your broker needs auth
go run .                        # dashboard served on http://localhost:8080
```

**3. Frontend** (dev mode, optional — backend already serves a built copy)
```bash
cd Frontend
npm install && npm run dev
```

**Without hardware** — run the Python simulator in place of the ESP32:
```bash
cd Tools && python simulator_esp32.py
```

Demo accounts (seeded on first run, **change for any real deployment**):
`admin@despro.test / admin123` · `nadia@despro.test / operator123` · `raka@despro.test / viewer123`

---

## Security & hardening roadmap

This is a lab/academic deployment. Before production use:

- [ ] Restrict the cloud firewall to only the ports in use (currently permissive).
- [ ] Migrate SSH from password to key-based auth.
- [ ] Rotate all seed/default passwords and broker credentials.
- [ ] Move backend secrets to an `EnvironmentFile` / secret manager (not inline in the unit file).
- [ ] Add TLS to the MQTT broker and the dashboard.

---

## Project status

Firmware is implemented (full state machine, nested telemetry, LCD readout, auto-protection). Hardware bring-up is in progress: electrical bench tests pass; panel-box integration and vibration-threshold calibration against a real motor are ongoing. Database persistence (PostgreSQL) is wired but optional.

## Author

**Shofy Ansori** — <your role: firmware, backend, frontend, electrical>.
Design Project 2, Electrical Engineering, Universitas Muhammadiyah Jakarta.

## License

MIT — see [LICENSE](LICENSE).
