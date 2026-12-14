# Runbook Deploy — G-2 Despro ke VPS SumoPod

Urutan dijalankan DI VPS (setelah SSH masuk sebagai root/despro).
Ganti IP_VPS, dan semua "GANTI_..." dengan nilai asli.

## 0. Prasyarat saat order di SumoPod
- VPS **IP Publik dedicated** (BUKAN VPS NAT)
- Region **Jakarta**
- OS **Ubuntu 22.04 / 24.04 LTS**
- Min **2 vCPU / 2 GB / 40 GB**

## 1. Masuk & amankan
    ssh root@IP_VPS
    apt update && apt upgrade -y
    adduser despro && usermod -aG sudo despro
    ufw allow 22 && ufw allow 8080 && ufw allow 1883 && ufw enable

## 2. Mosquitto (broker) + auth
    apt install -y mosquitto mosquitto-clients
    mosquitto_passwd -c /etc/mosquitto/passwd espdevice    # set password broker
    # salin Deploy/mosquitto-despro.conf -> /etc/mosquitto/conf.d/despro.conf
    systemctl restart mosquitto

## 3. Backend Go
    # Opsi A: build di laptop -> scp binary + folder web ke /home/despro/despro-backend
    # Opsi B: install Go di VPS, clone, go build
    # (main.go akan diupdate dulu: baca env MQTT + serve folder dist/ frontend)
    # salin Deploy/despro-backend.service -> /etc/systemd/system/
    systemctl daemon-reload && systemctl enable --now despro-backend
    systemctl status despro-backend

## 4. Frontend
    # di laptop: cd Frontend && npm run build  -> hasil folder dist/
    # kirim dist/ ke VPS, backend serve folder itu

## 5. Cek
    # buka http://IP_VPS:8080  -> dashboard harus muncul
    # simulator/ESP connect ke IP_VPS:1883 pakai user espdevice + password

## Catatan
- Yang connect ke broker (simulator, backend, ESP32) semua pakai user+password espdevice.
- Kalau despro selesai: DESTROY VPS di dashboard SumoPod (bukan cuma stop) biar stop ditagih.
