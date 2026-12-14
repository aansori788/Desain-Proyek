# Persiapan Elektrikal & Firmware — Sistem Monitoring & Proteksi Motor

Referensi kerja fase hardware. Dibuat dari desain simulator yang sudah matang
(evaluate_health multi-parameter, run-state MATI/STARTING/RUNNING, interlock,
inrush blanking, re-subscribe on reconnect).

Komponen: ESP32 DevKit · PZEM-004T v3 (listrik) · MPU-6050 (getaran) ·
Relay + Kontaktor (pemutus) · Motor induksi 1-fasa 220V.

---

## 1. Tabel koneksi pin — sisi kendali (DC)

| Komponen       | Pin komponen | → ESP32        | Antarmuka                         |
|----------------|--------------|----------------|-----------------------------------|
| PZEM-004T      | 5V           | 5V (VIN)       | power                             |
|                | GND          | GND            | ground bersama                    |
|                | TX           | GPIO16 (RX2)   | UART2 — **lewat voltage divider** |
|                | RX           | GPIO17 (TX2)   | UART2                             |
| MPU-6050       | VCC          | 3.3V           | power                             |
|                | GND          | GND            | ground bersama                    |
|                | SDA          | GPIO21         | I2C                               |
|                | SCL          | GPIO22         | I2C                               |
|                | AD0          | GND            | kunci alamat 0x68                 |
| Relay module   | VCC          | 5V             | power                             |
|                | GND          | GND            | ground bersama                    |
|                | IN           | GPIO23         | kontrol cut                       |

**Wajib diperhatikan:**
1. PZEM TX → ESP RX: turunkan 5V→3.3V. Pembagi tegangan R1=1kΩ (seri) + R2=2kΩ (ke GND),
   atau level shifter. Jalur ESP TX→PZEM RX aman langsung.
2. ESP di-power terpisah (adaptor 5V), BUKAN dari motor → telemetri tetap jalan saat motor mati.
3. Semua GND disambung jadi satu. Tanpa common ground, UART/I2C baca sampah.
4. MPU-6050 dipasang menempel kuat ke body motor (baut/lem kuat) supaya getaran kebaca.

---

## 2. Sisi daya AC 220V ⚠️ BAHAYA

| Sambungan        | Keterangan                                                        |
|------------------|-------------------------------------------------------------------|
| PZEM tegangan    | 2 terminal V diparalel ke L–N sumber 220V                         |
| PZEM arus        | CT clamp menjepit kabel **L** yang menuju motor (hanya L, bukan N)|
| Relay → beban    | GPIO23 → relay IN → kontak relay energize **coil kontaktor** → kontaktor putus/sambung L motor |

**Aturan keras:**
- Jangan switch motor langsung dari relay kecil. Inrush motor induksi 5–6× nominal → kontak gosong.
  Relay hanya mendrive coil kontaktor; kontaktor yang pegang arus motor.
- Fail-safe: rangkai agar coil harus ter-energize untuk motor jalan. ESP mati → coil lepas → motor OFF.
- MCB/fuse di depan, enklosur tertutup, isolasi rapi. Wiring AC diawasi dosen/teknisi.

---

## 3. Bill of Materials (BOM)

| # | Item                          | Jumlah | Catatan                                  |
|---|-------------------------------|--------|------------------------------------------|
| 1 | ESP32 DevKit (esp32dev)       | 1      | sudah dipakai di platformio.ini          |
| 2 | PZEM-004T v3.0 + coil CT      | 1      | versi TTL/UART                           |
| 3 | MPU-6050 module               | 1      | GY-521                                    |
| 4 | Relay module 5V 1-channel     | 1      | drive coil kontaktor                      |
| 5 | Kontaktor (sesuai arus motor) | 1      | mis. 220V coil, rating ≥ arus motor       |
| 6 | Resistor 1kΩ & 2kΩ            | @1     | voltage divider PZEM TX                   |
| 7 | Adaptor 5V ≥2A                | 1      | power ESP + modul (terpisah dari motor)   |
| 8 | MCB/fuse + enklosur + kabel   | -      | pengaman sisi AC                          |
| 9 | Motor induksi 1-fasa 220V     | 1      | sesuai despro                             |

---

## 4. Struktur firmware (ESP32 C++ / PlatformIO)

Lokasi: `Embedded/Firmware/` (PlatformIO, board esp32dev, framework arduino).

### 4a. Library yang perlu DITAMBAH ke platformio.ini
Sudah ada: `knolleary/PubSubClient`, `bblanchon/ArduinoJson`.
Tambahkan:
    mandulkobo/PZEM-004T-v30        ; baca V/I/P/F/PF/E via UART
    electroniccats/MPU6050          ; atau tockn/MPU6050_tockn (getaran)

### 4b. Pemetaan simulator → firmware
| Fungsi simulator (Python)     | Padanan firmware (C++)                                  |
|-------------------------------|--------------------------------------------------------|
| on_connect re-subscribe       | di mqttReconnect(): mqtt.subscribe(TOPIC_COMMAND) tiap konek |
| read_sensors()                | pzem.voltage()/current()/power()/..., mpu.getAcceleration() |
| RMS getaran                   | hitung dari ax/ay/az (buang gravitasi), RMS window      |
| evaluate_health()             | fungsi worst-of(volt, rms, current) → status            |
| run_state STOPPED/STARTING/RUNNING | enum + timer STARTING (blank arus saat inrush)     |
| on_command CUT/RESET/START    | callback mqtt → set relay + run_state (+ interlock)     |
| published_status()            | map ke MATI/STARTING/NORMAL/WARNING/DANGER/BROKEN       |

### 4c. Yang masih KURANG di main.cpp saat ini
main.cpp sekarang = publisher dummy saja. Yang belum ada:
- [ ] Auth MQTT: `mqtt.connect(cid, MQTT_USER, MQTT_PASS)` — broker sudah wajib auth
- [ ] MQTT_HOST diarahkan ke VPS <VPS_IP> (saat ini 192.168.x.x hotspot)
- [ ] Subscribe TOPIC_COMMAND + callback (START/CUT/RESET) + re-subscribe di reconnect
- [ ] Baca sensor nyata (PZEM UART2, MPU I2C) menggantikan dummy
- [ ] Hitung RMS getaran dari accel
- [ ] Logika proteksi (evaluate_health, run-state, interlock, inrush blank)
- [ ] Kontrol relay GPIO23 (fail-safe)
- [ ] Publish status (retained) ke TOPIC_STATUS

### 4d. Topik MQTT (sesuai kontrak)
    motor/motor-01/telemetry   (ESP → server, tiap 2s)
    motor/motor-01/status      (ESP → server, retained)
    motor/motor-01/command     (server → ESP: START/CUT/RESET)
    motor/motor-01/ack         (ESP → server, balasan command)

---

## 5. Urutan bring-up yang disarankan
1. Rakit sisi kendali (ESP + PZEM + MPU + relay) di breadboard, TANPA AC dulu.
2. Uji baca PZEM (pakai beban kecil/colokan uji) & MPU (gerakkan tangan) → serial monitor.
3. Uji MQTT ke VPS + auth + subscribe command → cek dashboard.
4. Port logika proteksi dari simulator.
5. Terakhir, baru sambung sisi AC 220V + kontaktor (dengan pengawasan).

---

## 6. Catatan revisi — BACA sebelum tulis ulang main.cpp
(hasil review skematik, 2026-12-10)

- **Relay**: modul **active-LOW** di **GPIO27** (bukan D5 — D5 strapping).
  Baris PERTAMA di setup(), sebelum WiFi/MQTT:
      pinMode(RELAY_PIN, OUTPUT);
      digitalWrite(RELAY_PIN, HIGH);   // active-low: HIGH = relay OFF (motor cut)
  Logika: LOW = motor jalan, HIGH = cut. Tes sekali pas colok power (relay jangan klik sebelum sketch jalan).
- **PZEM**: UART2 — PZEM TX -> GPIO16 (RX2) LEWAT divider R1 1k/R2 2k; PZEM RX -> GPIO17 (TX2). 9600 baud. Lib: PZEM004Tv30.
- **MPU-6050**: I2C GPIO21 (SDA) / GPIO22 (SCL), VCC **3.3V**, AD0 -> GND (0x68). Lib: MPU6050. **Clock I2C 100kHz** (MPU jarak 50-100cm dari panel).
- **LCD I2C**: bus I2C yang SAMA (21/22), VCC 3.3V, alamat 0x27/0x3F. Lib: LiquidCrystal_I2C.
- **Pull-up I2C**: sudah ada di modul MPU & backpack LCD — TIDAK perlu nambah resistor.
- **MQTT**: WAJIB auth (user+pass), host = IP VPS <VPS_IP> (bukan 192.168.x.x), subscribe TOPIC_COMMAND + **re-subscribe tiap reconnect**.
- **Common ground**: semua GND (ESP/PZEM/MPU/LCD/relay) balik ke COM PSU.
- **Jarak MPU**: kabel twisted/shielded pendek, dijauhin dari kabel daya motor (EMI). Jawaban dosen: I2C jarak pendek; proper-nya MCU lokal + RS485/ESP-NOW atau I2C extender (P82B715).
- **Port dari simulator**: evaluate_health (worst-of V/I/RMS), run-state MATI/STARTING/RUNNING, interlock (START diblok saat tripped), inrush blanking saat STARTING.
