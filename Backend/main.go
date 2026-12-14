// Backend - Design Project 2
// Sistem Monitoring & Proteksi Motor Listrik Berbasis IoT
//
// Peran backend:
//   - SUBSCRIBE telemetry / status / ack   (nerima data dari ESP)
//   - PUBLISH  command                      (kirim CUT/RESET ke ESP)
//   - HTTP POST /api/command                (dipicu tombol dashboard/Postman)
//   - SSE  /events                          (push telemetry live ke browser)
//   - Serve dashboard statis di  /          (folder ./web)
//
// Jalan: go run .   (dari folder Backend; broker Mosquitto harus hidup)
package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"sync"
	"sync/atomic"
	"syscall"
	"time"

	_ "github.com/lib/pq"
	mqtt "github.com/eclipse/paho.mqtt.golang"
)

// ==================== KONFIGURASI ====================
// Topik MQTT (tetap)
const (
	topicTelemetry = "motor/motor-01/telemetry"
	topicStatus    = "motor/motor-01/status"
	topicCommand   = "motor/motor-01/command"
	topicAck       = "motor/motor-01/ack"
)

// Konfigurasi runtime - bisa dioverride lewat environment variable.
//   Lokal : pakai default (localhost, anonymous, folder "web").
//   VPS   : set MQTT_BROKER, MQTT_USER, MQTT_PASS, PORT, STATIC_DIR.
func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

var (
	mqttBroker = env("MQTT_BROKER", "tcp://localhost:1883")
	mqttUser   = env("MQTT_USER", "")
	mqttPass   = env("MQTT_PASS", "")
	httpAddr   = ":" + env("PORT", "8080")
	staticDir  = env("STATIC_DIR", "web")
)

// ==================== STRUCT (sesuai KONTRAK DATA) ====================
type Listrik struct {
	V  float64 `json:"v"`
	I  float64 `json:"i"`
	P  float64 `json:"p"`
	F  float64 `json:"f"`
	PF float64 `json:"pf"`
	E  float64 `json:"e"`
}
type Getaran struct {
	Ax  float64 `json:"ax"`
	Ay  float64 `json:"ay"`
	Az  float64 `json:"az"`
	Rms float64 `json:"rms"`
}
type Telemetry struct {
	DeviceID string  `json:"device_id"`
	Ts       string  `json:"ts"`
	Listrik  Listrik `json:"listrik"`
	Getaran  Getaran `json:"getaran"`
	Status   string  `json:"status"`
}
type StatusMsg struct {
	DeviceID string `json:"device_id"`
	Ts       string `json:"ts"`
	Status   string `json:"status"`
}
type Ack struct {
	CmdID  string `json:"cmd_id"`
	Cmd    string `json:"cmd"`
	Result string `json:"result"`
	Status string `json:"status"`
	Ts     string `json:"ts"`
}
type Command struct {
	CmdID  string `json:"cmd_id"`
	Cmd    string `json:"cmd"`
	Source string `json:"source"`
	Ts     string `json:"ts"`
}
type CommandRequest struct {
	Cmd string `json:"cmd"`
}

// ==================== SSE HUB (push data live ke browser) ====================
// Satu arah server->browser. Pakai HANYA library bawaan Go (tanpa dependency).
type Hub struct {
	mu      sync.Mutex
	clients map[chan string]bool
}

func newHub() *Hub { return &Hub{clients: make(map[chan string]bool)} }

func (h *Hub) add() chan string {
	ch := make(chan string, 16)
	h.mu.Lock()
	h.clients[ch] = true
	h.mu.Unlock()
	return ch
}
func (h *Hub) remove(ch chan string) {
	h.mu.Lock()
	if _, ok := h.clients[ch]; ok {
		delete(h.clients, ch)
		close(ch)
	}
	h.mu.Unlock()
}
func (h *Hub) broadcast(msg string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch := range h.clients {
		select {
		case ch <- msg:
		default: // browser lambat -> lewati, jangan blok
		}
	}
}

var hub = newHub()
var db *sql.DB

// Endpoint SSE: browser konek ke sini, lalu dapat aliran telemetry.
func sseHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming tidak didukung", http.StatusInternalServerError)
		return
	}
	ch := hub.add()
	defer hub.remove(ch)
	log.Printf("[SSE] browser terhubung")
	for {
		select {
		case msg := <-ch:
			fmt.Fprintf(w, "data: %s\n\n", msg) // format SSE: "data: <isi>\n\n"
			flusher.Flush()
		case <-r.Context().Done():
			log.Printf("[SSE] browser putus")
			return
		}
	}
}

// ==================== UTIL ====================
var cmdSeq uint64

func newCmdID() string {
	n := atomic.AddUint64(&cmdSeq, 1)
	return fmt.Sprintf("%d-%02d", time.Now().Unix(), n)
}
func nowISO() string {
	return time.Now().Format("2006-01-02T15:04:05-07:00")
}

// ==================== CALLBACK PESAN MASUK ====================
func onTelemetry(client mqtt.Client, msg mqtt.Message) {
	var t Telemetry
	if err := json.Unmarshal(msg.Payload(), &t); err != nil {
		log.Printf("[WARN] telemetry JSON invalid: %v", err)
		return
	}
	hub.broadcast(string(msg.Payload())) // dorong ke semua browser yang konek
	go insertTelemetry(t)        // simpan ke DB (kalau aktif)
	fmt.Printf("[TELEMETRY] [%s] %s | V=%.2f I=%.2f P=%.2f F=%.2f PF=%.2f E=%.2f | RMS=%.2f | status=%s\n",
		t.Ts, t.DeviceID, t.Listrik.V, t.Listrik.I, t.Listrik.P, t.Listrik.F, t.Listrik.PF, t.Listrik.E,
		t.Getaran.Rms, t.Status)
}
func onStatus(client mqtt.Client, msg mqtt.Message) {
	var s StatusMsg
	if err := json.Unmarshal(msg.Payload(), &s); err != nil {
		log.Printf("[WARN] status JSON invalid: %v", err)
		return
	}
	fmt.Printf("[STATUS]    %s -> %s\n", s.DeviceID, s.Status)
}
func onAck(client mqtt.Client, msg mqtt.Message) {
	var a Ack
	if err := json.Unmarshal(msg.Payload(), &a); err != nil {
		log.Printf("[WARN] ack JSON invalid: %v", err)
		return
	}
	fmt.Printf("[ACK]       cmd_id=%s cmd=%s result=%s status=%s\n", a.CmdID, a.Cmd, a.Result, a.Status)
}

// ==================== HTTP: POST /api/command ====================
func makeCommandHandler(client mqtt.Client) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "gunakan metode POST", http.StatusMethodNotAllowed)
			return
		}
		var req CommandRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "body JSON invalid", http.StatusBadRequest)
			return
		}
		if req.Cmd != "CUT" && req.Cmd != "RESET" && req.Cmd != "START" {
			http.Error(w, "cmd harus CUT, RESET, atau START", http.StatusBadRequest)
			return
		}
		cmd := Command{CmdID: newCmdID(), Cmd: req.Cmd, Source: "web_manual", Ts: nowISO()}
		payload, _ := json.Marshal(cmd)
		client.Publish(topicCommand, 1, false, payload).Wait()
		log.Printf("[HTTP] command dipublish: %s (cmd_id=%s)", cmd.Cmd, cmd.CmdID)

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{
			"status": "published", "cmd_id": cmd.CmdID, "cmd": cmd.Cmd,
		})
	}
}

// spaHandler: serve file statis dari dir; kalau path bukan file yang ada,
// balikin index.html supaya refresh di dashboard tetap kebuka.
func spaHandler(dir string) http.Handler {
	fs := http.FileServer(http.Dir(dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clean := filepath.Join(dir, filepath.Clean(r.URL.Path))
		if info, err := os.Stat(clean); err == nil && !info.IsDir() {
			fs.ServeHTTP(w, r)
			return
		}
		http.ServeFile(w, r, filepath.Join(dir, "index.html"))
	})
}

func initDB() {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		return // tanpa DB -> backend tetap jalan, histori tidak disimpan
	}
	d, err := sql.Open("postgres", dsn)
	if err != nil {
		log.Printf("[DB] open gagal: %v", err)
		return
	}
	if err := d.Ping(); err != nil {
		log.Printf("[DB] ping gagal: %v (histori dinonaktifkan)", err)
		return
	}
	db = d
	log.Printf("[DB] terhubung ke PostgreSQL")
}

func insertTelemetry(t Telemetry) {
	if db == nil {
		return
	}
	tm, err := time.Parse(time.RFC3339, t.Ts)
	if err != nil {
		tm = time.Now()
	}
	_, err = db.Exec(`INSERT INTO telemetry
		(device_id, ts, v, i, p, f, pf, e, ax, ay, az, rms, status)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
		t.DeviceID, tm, t.Listrik.V, t.Listrik.I, t.Listrik.P, t.Listrik.F, t.Listrik.PF, t.Listrik.E,
		t.Getaran.Ax, t.Getaran.Ay, t.Getaran.Az, t.Getaran.Rms, t.Status)
	if err != nil {
		log.Printf("[DB] insert gagal: %v", err)
	}
}

func historyHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		http.Error(w, "database tidak aktif", http.StatusServiceUnavailable)
		return
	}
	limit := 500
	if q := r.URL.Query().Get("limit"); q != "" {
		if n, err := strconv.Atoi(q); err == nil && n > 0 && n <= 5000 {
			limit = n
		}
	}
	// filter waktu opsional: ?from=ISO&to=ISO
	query := `SELECT device_id, ts, v,i,p,f,pf,e, ax,ay,az,rms, status FROM telemetry WHERE device_id=$1`
	args := []interface{}{"motor-01"}
	if from := r.URL.Query().Get("from"); from != "" {
		args = append(args, from)
		query += fmt.Sprintf(" AND ts >= $%d", len(args))
	}
	if to := r.URL.Query().Get("to"); to != "" {
		args = append(args, to)
		query += fmt.Sprintf(" AND ts <= $%d", len(args))
	}
	args = append(args, limit)
	query += fmt.Sprintf(" ORDER BY ts DESC LIMIT $%d", len(args))
	rows, err := db.Query(query, args...)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()
	out := []Telemetry{}
	for rows.Next() {
		var t Telemetry
		var tm time.Time
		if err := rows.Scan(&t.DeviceID, &tm, &t.Listrik.V, &t.Listrik.I, &t.Listrik.P, &t.Listrik.F, &t.Listrik.PF, &t.Listrik.E,
			&t.Getaran.Ax, &t.Getaran.Ay, &t.Getaran.Az, &t.Getaran.Rms, &t.Status); err != nil {
			continue
		}
		t.Ts = tm.Format(time.RFC3339)
		out = append(out, t)
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(out)
}

func main() {
	seedUsers()
	initDB()
	broker := mqttBroker

	opts := mqtt.NewClientOptions()
	opts.AddBroker(broker)
	opts.SetClientID("despro-backend")
	if mqttUser != "" {
		opts.SetUsername(mqttUser)
		opts.SetPassword(mqttPass)
	}
	opts.SetAutoReconnect(true)
	opts.SetOnConnectHandler(func(c mqtt.Client) {
		log.Printf("Terhubung ke broker %s", broker)
		c.Subscribe(topicTelemetry, 0, onTelemetry)
		c.Subscribe(topicStatus, 1, onStatus)
		c.Subscribe(topicAck, 1, onAck)
		log.Printf("Subscribed: telemetry (QoS0), status (QoS1), ack (QoS1)")
	})
	opts.SetConnectionLostHandler(func(c mqtt.Client, err error) {
		log.Printf("[WARN] koneksi broker terputus: %v", err)
	})

	client := mqtt.NewClient(opts)
	log.Printf("Menyambung ke broker %s ...", broker)
	if token := client.Connect(); token.Wait() && token.Error() != nil {
		log.Fatalf("[FATAL] gagal connect broker: %v (pastikan Mosquitto hidup)", token.Error())
	}

	// Rute HTTP
	http.HandleFunc("/api/login", loginHandler)
	http.HandleFunc("/api/logout", logoutHandler)
	http.HandleFunc("/api/me", meHandler)
	http.Handle("/api/users", requireRole(http.HandlerFunc(usersListHandler), "Admin"))
	http.Handle("/api/users/create", requireRole(http.HandlerFunc(usersCreateHandler), "Admin"))
	http.Handle("/api/users/update", requireRole(http.HandlerFunc(usersUpdateHandler), "Admin"))
	http.Handle("/api/users/delete", requireRole(http.HandlerFunc(usersDeleteHandler), "Admin"))
	http.Handle("/api/command", requireRole(makeCommandHandler(client), "Admin", "Operator")) // tombol -> publish command
	http.Handle("/api/history", requireRole(http.HandlerFunc(historyHandler), "Admin", "Operator", "Viewer"))
	http.HandleFunc("/events", sseHandler)                      // SSE push telemetry
	http.Handle("/", spaHandler(staticDir))                     // dashboard statis (build Vite)

	go func() {
		log.Printf("HTTP server jalan di %s", httpAddr)
		log.Printf("  Dashboard : http://localhost%s", httpAddr)
		log.Printf("  Command   : POST http://localhost%s/api/command", httpAddr)
		if err := http.ListenAndServe(httpAddr, nil); err != nil {
			log.Fatalf("[FATAL] HTTP server gagal: %v", err)
		}
	}()

	sig := make(chan os.Signal, 1)
	signal.Notify(sig, syscall.SIGINT, syscall.SIGTERM)
	<-sig

	log.Println("Shutdown ...")
	client.Disconnect(250)
	time.Sleep(100 * time.Millisecond)
	log.Println("Selesai.")
}
