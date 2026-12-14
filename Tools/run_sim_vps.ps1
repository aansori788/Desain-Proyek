# Jalanin simulator -> broker VPS.
# Salin file ini jadi run_sim_vps.local.ps1 (git-ignored) lalu isi nilai asli,
# atau set environment variable dulu sebelum run.
$env:MQTT_BROKER_HOST="<VPS_IP>"
$env:MQTT_USER="<MQTT_USER>"
$env:MQTT_PASS="<MQTT_PASSWORD>"
python simulator_esp32.py
