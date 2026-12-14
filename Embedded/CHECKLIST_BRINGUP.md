# Checklist Bring-Up — Firmware & Hardware Motor Monitoring

Urutan WAJIB: sisi kendali dulu TANPA 220V, sisi AC paling terakhir.

## Tahap 0 — Sebelum colok
- [ ] Isi `SSID` & `PASS` di main.cpp (hotspot HP)
- [ ] Hotspot HP nyala — **pastikan 2.4GHz** (ESP32 TIDAK bisa 5GHz!)
- [ ] Laptop (broker) & VPS reachable
- [ ] JANGAN sambung 220V AC dulu

## Tahap 1 — Upload & boot (tanpa AC)
- [ ] Build + upload di PlatformIO, buka serial monitor 115200
- Harapan serial:
  - `MPU OK`
  - `WiFi .... OK <ip>`
  - `MQTT OK`
  - `[PUB] MATI v=.. i=.. rms=..` tiap 2 dtk
- Kalau gagal:
  - `MPU GAGAL` → cek SDA=21/SCL=22, VCC MPU 3.3V, AD0→GND. Coba I2C scanner.
  - WiFi stuck di titik-titik → SSID/PASS salah, atau hotspot ke-set 5GHz
  - MQTT `rc=-2/-4` → host/port salah atau VPS firewall. `rc=5` → user/pass/auth salah.
  - LCD blank → alamat bukan 0x27, coba 0x3F (I2C scanner)

## Tahap 2 — PZEM baca listrik
- [ ] Kasih beban uji ke PZEM (colokan lampu) atau ukur stop kontak
- Harapan: v~220, i sesuai beban (bukan NAN/0 terus)
- Kalau gagal:
  - v=0/NAN → cek divider (PZEM TX→R1→RX2), GND common, VCC PZEM 5V, pin RX2/TX2
  - i=0 → CT belum jepit kabel L beban / arah CT kebalik

## Tahap 3 — MPU baca getaran
- [ ] Ketuk/goyang sensor
- Harapan: ax/ay/az berubah, `rms` naik saat digoyang, ~0 saat diam

## Tahap 4 — Data masuk web
- [ ] Buka dashboard VPS:8080
- Harapan: kartu update tiap 2 dtk, History nambah row
- Kalau serial ada tapi web kosong → cek backend jalan + topik `motor/motor-01/telemetry`

## Tahap 5 — Command START / CUT / RESET
- [ ] START di web → STARTING (~6 dtk) → NORMAL, relay klik ON
- [ ] Break/CUT → BROKEN, relay OFF
- [ ] RESET → MATI, relay tetap OFF
- [ ] START saat BROKEN → DITOLAK (interlock), cek ACK "BLOCKED"
- Kalau command nggak nyampe → cek log MQTT re-subscribe, format payload

## Tahap 6 — Kalibrasi RMS (motor nyata)
- [ ] Motor jalan normal → catat angka `rms` di serial (mis. 0.15)
- [ ] Set `RMS_WARN` sedikit di atas normal (mis. 0.35), `RMS_DANGER` lebih tinggi (mis. 0.60)
- [ ] Uji getaran berlebih → harus WARNING lalu DANGER → auto-trip

## Tahap 7 — Sisi AC (TERAKHIR, diawasi)
- [ ] MCB OFF saat wiring
- [ ] Sambung kontaktor, cek coil 220V
- [ ] **Fail-safe test**: cabut power ESP → motor HARUS OFF
- [ ] Baru uji proteksi end-to-end (overcurrent/getaran → cut)
