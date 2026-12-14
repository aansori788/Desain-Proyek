# Backend MQTT Subscriber - Despro 2

Subscriber Go yang menerima telemetry motor dari broker MQTT, parse JSON
sesuai kontrak data, lalu menampilkannya di console.

Tahap ini: subscribe + parse + print. Belum ada database / REST API / WebSocket.

## Prasyarat
- Go terinstall (cek: `go version`)
- Broker Mosquitto hidup di localhost:1883

## Menjalankan
```
go mod tidy    # download library paho.mqtt.golang + go.sum
go run .
```

## Menguji tanpa ESP32
Publish JSON dummy dari MQTT Explorer ke topic `motor/motor-01/telemetry`:
```json
{"device_id":"motor-01","ts":"2026-11-08T14:23:05+07:00","listrik":{"v":220.50,"i":1.80,"p":390.20,"f":50.00,"pf":0.98,"e":1.23},"getaran":{"ax":0.01,"ay":-0.02,"az":1.00,"rms":0.05},"status":"NORMAL"}
```
Console harus menampilkan satu baris ter-format.
