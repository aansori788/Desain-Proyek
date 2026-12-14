"""
Simulator ESP32 (pengganti hardware) - Design Project 2
========================================================
Meniru perilaku ESP32: baca "sensor" (dummy), HITUNG STATUS dari threshold,
AUTO-CUT saat DANGER, dan TERIMA command CUT/RESET dari backend/web.
Dipakai untuk prototipe + testing logika proteksi TANPA hardware.

Logika di file ini = cetak biru untuk firmware ESP nanti (tinggal port ke C++).

CATATAN: ini ALAT TES. Di sistem final, yang menjalankan logika ini adalah ESP32.

Prasyarat:  pip install paho-mqtt
Jalankan :  python simulator_esp32.py   (broker Mosquitto harus hidup)
Stop     :  Ctrl+C
"""

import os
import json
import time
import random
from datetime import datetime, timezone, timedelta

import paho.mqtt.client as mqtt

# ==================== KONFIGURASI ====================
BROKER_HOST = os.getenv("MQTT_BROKER_HOST", "localhost")
BROKER_PORT = int(os.getenv("MQTT_BROKER_PORT", "1883"))
MQTT_USER   = os.getenv("MQTT_USER", "")
MQTT_PASS   = os.getenv("MQTT_PASS", "")
DEVICE_ID   = "motor-01"
INTERVAL    = 2.0  # detik

TOPIC_TELEMETRY = f"motor/{DEVICE_ID}/telemetry"
TOPIC_STATUS    = f"motor/{DEVICE_ID}/status"
TOPIC_COMMAND   = f"motor/{DEVICE_ID}/command"   # <-- simulator SUBSCRIBE ini (seperti ESP)
TOPIC_ACK       = f"motor/{DEVICE_ID}/ack"

# ---- THRESHOLD GETARAN (PLACEHOLDER!) ----
# Angka ini HANYA untuk mendemokan logika. Nilai asli ditetapkan empiris
# setelah mengukur motor nyata. RMS berbasis percepatan (g).
RMS_WARNING = 0.15   # g : >= ini -> WARNING
RMS_DANGER  = 0.30   # g : >= ini -> DANGER
DANGER_COUNT_LIMIT = 3   # berapa siklus berturut DANGER sebelum auto-cut (debounce)

# ---- AMBANG LISTRIK (PLACEHOLDER! kalibrasi dari nameplate motor) ----
I_NOMINAL = 1.80                       # arus nominal (A)
I_WARN, I_DANGER = 3.0, 4.0            # overcurrent (A)
V_LOW_WARN, V_HI_WARN = 210, 230       # tegangan (V)
V_LOW_DANGER, V_HI_DANGER = 205, 235
STARTING_CYCLES = 3                    # siklus inrush sebelum RUNNING penuh

# ---- SKENARIO SIMULASI ----
# "steady"   : nilai jitter di sekitar normal (buat uji aliran data biasa)
# "escalate" : getaran naik perlahan sampai DANGER -> auto-cut (buat demo proteksi)
SCENARIO = "escalate"

WIB = timezone(timedelta(hours=7))

# ==================== STATE (meniru variabel internal ESP) ====================
status         = "STARTING"
danger_counter = 0
tripped        = False       # True = relay trip (fault latch) -> perlu RESET
run_state      = "STARTING"  # STOPPED | STARTING | RUNNING (kondisi fisik motor)
health         = "NORMAL"    # NORMAL | WARNING | DANGER (hanya berarti saat RUNNING)
starting_count = 0
rms_drift      = 0.0
energy         = 1.23


def now_iso():
    return datetime.now(WIB).strftime("%Y-%m-%dT%H:%M:%S+07:00")


def j(base, spread):
    """jitter: nilai dasar + derau, 2 desimal."""
    return round(base + random.uniform(-1, 1) * spread, 2)


_SEV = {"NORMAL": 0, "WARNING": 1, "DANGER": 2}

def _lvl_current(i):
    if i >= I_DANGER: return "DANGER"
    if i >= I_WARN:   return "WARNING"
    return "NORMAL"

def _lvl_voltage(v):
    if v <= V_LOW_DANGER or v >= V_HI_DANGER: return "DANGER"
    if v <= V_LOW_WARN or v >= V_HI_WARN:     return "WARNING"
    return "NORMAL"

def _lvl_rms(rms):
    if rms >= RMS_DANGER:  return "DANGER"
    if rms >= RMS_WARNING: return "WARNING"
    return "NORMAL"

def evaluate_health(s, blank_current=False):
    """Proteksi MULTI-PARAMETER: status = yang paling parah di antara
    tegangan, getaran (RMS), dan arus. Saat STARTING arus di-blank (inrush)."""
    levels = [_lvl_voltage(s["v"]), _lvl_rms(s["rms"])]
    if not blank_current:
        levels.append(_lvl_current(s["i"]))
    return max(levels, key=lambda L: _SEV[L])

def published_status():
    if tripped:                 return "BROKEN"
    if run_state == "STOPPED":  return "MATI"
    if run_state == "STARTING": return "STARTING"
    return health


def read_sensors():
    """Pembacaan 'sensor' dummy sesuai run-state motor."""
    global rms_drift
    if tripped or run_state == "STOPPED":
        # Motor mati: arus/daya/getaran ~0 (tegangan suplai tetap ada)
        return {"v": j(220.0, 2.0), "i": 0.0, "p": 0.0, "f": j(50.0, 0.10), "pf": 0.0,
                "e": energy, "ax": j(0.0, 0.005), "ay": j(0.0, 0.005), "az": j(1.0, 0.005), "rms": 0.0}
    if run_state == "STARTING":
        # Inrush: arus melonjak ~6x nominal (di-blank oleh proteksi)
        i = j(I_NOMINAL * 6, 0.8)
        v = j(218.0, 3.0)
        rms = round(abs(0.08 + random.uniform(-0.02, 0.02)), 2)
        return {"v": v, "i": i, "p": round(v * i * 0.8, 2), "f": j(50.0, 0.10), "pf": 0.80,
                "e": energy, "ax": j(0.0, 0.03), "ay": j(0.0, 0.03), "az": j(1.0, 0.03), "rms": rms}
    # RUNNING normal (+ escalate untuk demo proteksi)
    if SCENARIO == "escalate":
        rms_drift += 0.03
    rms = round(abs(0.05 + rms_drift + random.uniform(-0.01, 0.01)), 2)
    v = j(220.0, 2.0); i = j(I_NOMINAL, 0.10); pf = min(1.0, j(0.98, 0.02))
    return {"v": v, "i": i, "p": round(v * i * pf, 2), "f": j(50.0, 0.10), "pf": pf,
            "e": energy, "ax": j(0.0, 0.02), "ay": j(0.0, 0.02), "az": j(1.0, 0.02), "rms": rms}


def publish_ack(client, cmd_id, cmd, result):
    ack = {"cmd_id": cmd_id, "cmd": cmd, "result": result,
           "status": status, "ts": now_iso()}
    client.publish(TOPIC_ACK, json.dumps(ack), qos=1)
    print(f"  -> ACK: cmd={cmd} result={result}")


# ==================== CALLBACK: terima COMMAND dari backend/web ====================
# (Di ESP, ini fungsi yang dipanggil saat pesan masuk di topic command.)
def on_command(client, userdata, msg):
    global tripped, run_state, status, danger_counter, rms_drift, health, starting_count
    try:
        data = json.loads(msg.payload)
    except Exception as e:
        print(f"[WARN] command JSON invalid: {e}")
        return

    cmd    = data.get("cmd")
    cmd_id = data.get("cmd_id", "")
    print(f"[CMD] terima: {cmd} (cmd_id={cmd_id})")

    if cmd == "CUT":
        # Break manual dari web: trip relay, motor mati & terkunci.
        tripped = True
        run_state = "STOPPED"
        publish_ack(client, cmd_id, "CUT", "OK")

    elif cmd == "RESET":
        if not tripped:
            publish_ack(client, cmd_id, "RESET", "IGNORED")  # cuma relevan saat tripped
        else:
            # Lepas latch -> motor MATI (bukan langsung jalan). Perlu START untuk nyala.
            tripped = False
            run_state = "STOPPED"
            danger_counter = 0
            rms_drift = 0.0
            health = "NORMAL"
            publish_ack(client, cmd_id, "RESET", "OK")
            print("  RESET: latch dilepas, motor MATI (perlu START untuk nyala)")

    elif cmd == "START":
        if tripped:
            # INTERLOCK: tidak boleh start selama masih tripped. RESET dulu.
            publish_ack(client, cmd_id, "START", "BLOCKED")
            print("  START ditolak: masih TRIPPED, RESET dulu")
        elif run_state == "STOPPED":
            run_state = "STARTING"
            starting_count = 0
            rms_drift = 0.0
            publish_ack(client, cmd_id, "START", "OK")
            print("  START: motor starting (inrush, overcurrent di-blank)")
        else:
            publish_ack(client, cmd_id, "START", "IGNORED")  # sudah jalan

    else:
        publish_ack(client, cmd_id, str(cmd), "IGNORED")


def on_connect(client, userdata, flags, reason_code, properties):
    # Re-subscribe tiap (re)connect -> command (CUT/RESET) tetap jalan
    # walau koneksi sempat putus karena jaringan.
    client.subscribe(TOPIC_COMMAND, qos=1)
    print(f"[MQTT] terhubung, subscribe ulang: {TOPIC_COMMAND}")


def main():
    global status, danger_counter, tripped, run_state, health, starting_count, energy

    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="simulator-esp32")
    if MQTT_USER:
        client.username_pw_set(MQTT_USER, MQTT_PASS)
    client.on_message = on_command
    client.on_connect = on_connect           # re-subscribe otomatis saat reconnect
    client.connect(BROKER_HOST, BROKER_PORT, keepalive=60)
    client.loop_start()

    print(f"Simulator ESP32 (stand-in) -> {BROKER_HOST}:{BROKER_PORT}")
    print(f"  telemetry : {TOPIC_TELEMETRY} (tiap {INTERVAL}s)")
    print(f"  status    : {TOPIC_STATUS} (retained)")
    print(f"  command   : {TOPIC_COMMAND} (disubscribe)")
    print(f"  skenario  : {SCENARIO} | threshold RMS warn>={RMS_WARNING} danger>={RMS_DANGER}")
    print("Ctrl+C untuk berhenti.\n")

    try:
        while True:
            s = read_sensors()
            energy = round(energy + 0.001, 2)

            # ---- RUN-STATE + PROTEKSI MULTI-PARAMETER (otonom) ----
            if not tripped:
                if run_state == "STARTING":
                    starting_count += 1
                    hv = evaluate_health(s, blank_current=True)  # arus di-blank saat inrush
                    if hv == "DANGER":
                        danger_counter += 1
                        if danger_counter >= DANGER_COUNT_LIMIT:
                            tripped = True; run_state = "STOPPED"
                            print("  !! AUTO-CUT saat starting (getaran/tegangan bahaya)")
                    else:
                        danger_counter = 0
                    if not tripped and starting_count >= STARTING_CYCLES:
                        run_state = "RUNNING"; starting_count = 0
                        print("  -> inrush selesai, motor RUNNING (proteksi penuh)")
                elif run_state == "RUNNING":
                    health = evaluate_health(s, blank_current=False)  # tegangan+getaran+arus
                    if health == "DANGER":
                        danger_counter += 1
                        if danger_counter >= DANGER_COUNT_LIMIT:
                            tripped = True; run_state = "STOPPED"
                            print(f"  !! AUTO-CUT: DANGER {danger_counter}x berturut -> relay OFF")
                    else:
                        danger_counter = 0
                # STOPPED: tidak ada evaluasi (arus 0 itu wajar)
            status = published_status()

            # ---- Susun payload telemetry ----
            payload = {
                "device_id": DEVICE_ID,
                "ts": now_iso(),
                "listrik": {"v": s["v"], "i": s["i"], "p": s["p"],
                            "f": s["f"], "pf": s["pf"], "e": s["e"]},
                "getaran": {"ax": s["ax"], "ay": s["ay"], "az": s["az"], "rms": s["rms"]},
                "status": status,
            }
            client.publish(TOPIC_TELEMETRY, json.dumps(payload), qos=0, retain=False)
            # status retained: klien baru langsung tahu kondisi terakhir
            client.publish(TOPIC_STATUS, json.dumps(
                {"device_id": DEVICE_ID, "ts": now_iso(), "status": status}), qos=1, retain=True)

            print(f"[{status:8}] run={run_state:8} i={s['i']:5.2f} rms={s['rms']:.2f} cnt={danger_counter}")
            time.sleep(INTERVAL)

    except KeyboardInterrupt:
        print("\nBerhenti.")
    finally:
        client.loop_stop()
        client.disconnect()


if __name__ == "__main__":
    main()
