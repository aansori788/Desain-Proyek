# Catatan Kekurangan & TODO — Despro 2
## Sistem Monitoring & Proteksi Motor Listrik (G-2 Despro)

Dokumen hidup untuk memantau hal yang belum selesai, placeholder, dan keputusan
yang masih tertunda. Diperbarui seiring progres.

Terakhir diperbarui: 2026-12-10 (siang) - HISTORY + POLISH SELESAI

---

## A. Belum dibangun (fitur)
- [ ] Firmware ESP32 (main.cpp) masih dasar: WiFi + publish dummy. Belum ada:
      baca sensor nyata (MPU I2C, PZEM UART), hitung RMS, logika status, auto-cut,
      kontrol relay, subscribe command. Logika sudah ada di simulator Python — perlu diport ke C++.
- [x] Login screen — SELESAI (auth + role).
- [x] Pengaturan / manajemen akun (CRUD akun) — SELESAI (tabs Akun/Role/Menu, Admin-only).
- [~] Auth store: akun sekarang PERSIST ke users.json (tahan restart). SISA: password default (admin123 dll)
      masih hardcoded di seed + session masih in-memory (login ulang tiap backend restart).
      -> ganti password sebelum demo; pindah session ke DB saat ada VPS.
- [x] Auth + 3 role (Admin/Operator/Viewer) — SELESAI.
- [x] Tombol Keluar (logout) — SELESAI.
- [ ] Database (PostgreSQL) + simpan histori telemetry — ditunda (tunggu VPS).
- [ ] Deploy ke VPS — broker/backend/DB masih lokal.
- [ ] MQTT auth (username/password) — broker lokal masih anonymous.

## B. Placeholder (perlu nilai asli)
- [ ] Ambang getaran RMS (WARNING 0.15 / DANGER 0.30 g) — perlu ukur motor nyata.
- [ ] Rentang per-parameter di dashboard (RANGES di Dashboard.jsx) — placeholder.
- [ ] Timeline despro (Bulan 1/2/3) — perlu bulan kalender asli + validasi alokasi minggu.

## C. Keputusan desain belum tuntas
- [ ] RMS di simulator = angka DUMMY independen (base 0.05+drift), BUKAN dihitung dari ax/ay/az.
      Firmware ESP32: hitung RMS dari MPU6050 over window N sampel, BUANG komponen DC/gravitasi (az~1g) dulu,
      gabung 3 sumbu. Ambang 0.15/0.30 g juga placeholder -> kalibrasi motor nyata.
- [ ] RMS percepatan (g) vs ISO 10816 (mm/s) — ambang tak bisa pakai ISO langsung.
      Perlu diputuskan: ambang empiris atau konversi ke kecepatan.
- [ ] Getaran: proteksi pakai RMS, tapi dashboard chart AX/AY/AZ. RMS belum di-chart.
- [ ] Inkonsistensi proposal: tabel 3.7 (4 parameter) vs Bab 2 (6 parameter).
      Kontrak embedded pakai 6. (3.7 dibiarkan atas permintaan.)

## D. UX / tampilan (opsional)
- [x] Halaman Riwayat (History) - SELESAI. Tabel 13 kolom, filter waktu (hari ini/kemarin/minggu/bulan/rentang),
      pagination 25/hal, skeleton loading, export CSV. Endpoint /api/history diperluas (?from=&to=).
- [x] Skeleton loading di Beranda + History - SELESAI (shimmer saat data belum masuk).
- [x] Responsiveness: cap max-width konten dibuang - konten full-width ikut lebar layar.
- [x] Responsiveness mobile - SELESAI (basic). Sidebar drawer+backdrop, grid menumpuk, login/settings adaptif.
- [ ] Warna per-parameter tak terlihat berubah dgn simulator sekarang (nilai stay normal).
      Opsi: mode demo simulator yang dorong satu parameter ke warning/danger.
- [ ] Jendela chart = 2 menit (60 titik x 2 dtk). Desain Figma "30 MENIT". Bisa diperpanjang + label rentang.
- [ ] Tooltip hover di chart (nilai + jam di titik) — belum ada.
- [ ] Satuan di label sumbu Y — belum ada.

## E. Untuk tahap hardware
- [ ] Penempatan ESP32 dekat motor (batasan jarak I2C untuk MPU).
- [ ] Kalibrasi sensor + validasi vs alat ukur referensi.
- [ ] Wiring relay fail-safe (koordinasi tim elektrikal).
- [ ] Timing non-blocking di firmware (hindari delay() panjang).
- [ ] Sinkronisasi waktu: ESP NTP atau backend yang stempel ts.
- [ ] Uji keselamatan kelistrikan (220V) + rig pemicu fault.

## F. Teknis / utang teknis
- [ ] Frontend dev pakai Vite (:5173) proxy ke backend (:8080).
      Produksi perlu npm run build -> Go serve folder dist/.
- [ ] SSE lewat proxy Vite — jalan, pantau kalau ada buffering.
- [ ] Sitasi teori PZEM di proposal = plain-text (Mendeley bisa renumber).
- [ ] .venv nyasar di folder Backend (harmless, bisa dihapus).
- [ ] Simulator = alat tes, bukan komponen final (jangan masuk sidang sbg komponen sistem).
