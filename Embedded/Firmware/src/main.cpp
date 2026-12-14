// ================================================================
//  Monitoring & Proteksi Motor - ESP32
//  PZEM-004T (listrik, UART2) + MPU-6050 (getaran, I2C) + relay->kontaktor
//  Payload NESTED sesuai kontrak backend (device_id, listrik{}, getaran{}, status)
// ================================================================
#include <Arduino.h>
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <MPU6050.h>
#include <PZEM004Tv30.h>
#include <LiquidCrystal_I2C.h>
#include <time.h>
#include <math.h>
#include "secrets.h"

// ====== Kredensial jaringan & broker: isi di include/secrets.h ======
// (lihat include/secrets.example.h; secrets.h TIDAK di-commit ke git)
const char* SSID      = SECRET_WIFI_SSID;
const char* PASS      = SECRET_WIFI_PASS;
const char* MQTT_HOST = SECRET_MQTT_HOST;
const int   MQTT_PORT = SECRET_MQTT_PORT;
const char* MQTT_USER = SECRET_MQTT_USER;
const char* MQTT_PASS = SECRET_MQTT_PASS;
// ====================================================================

const char* DEVICE_ID       = "motor-01";
const char* TOPIC_TELEMETRY = "motor/motor-01/telemetry";
const char* TOPIC_STATUS    = "motor/motor-01/status";
const char* TOPIC_COMMAND   = "motor/motor-01/command";
const char* TOPIC_ACK       = "motor/motor-01/ack";

// ---- Pin ----
#define RELAY_PIN 27      // pin kontrol relay
#define RELAY_ACTIVE_LOW 0 // 1 = modul active-LOW (LOW=ON). Ganti ke 0 kalau relay KEBALIK (nyala pas harusnya mati)
#if RELAY_ACTIVE_LOW
  #define RELAY_ON  LOW
  #define RELAY_OFF HIGH
#else
  #define RELAY_ON  HIGH
  #define RELAY_OFF LOW
#endif
#define PZEM_RX   16      // ESP RX2 <- PZEM TX (lewat divider)
#define PZEM_TX   17      // ESP TX2 -> PZEM RX
#define I2C_SDA   21
#define I2C_SCL   22

#define USE_MPU   1       // 0 = jalan tanpa MPU (rms=0, tanpa error I2C). Set 1 kalau MPU udah tersambung.

// ---- Ambang proteksi listrik ----
const float I_WARN       = 3.0;
const float I_DANGER     = 4.0;
const float V_LOW_WARN   = 185.0;   // 220 -35
const float V_HI_WARN    = 255.0;   // 220 +35
const float V_LOW_DANGER = 180.0;   // 220 -40
const float V_HI_DANGER  = 260.0;   // 220 +40

// ---- Ambang getaran RMS (g) -- !! WAJIB KALIBRASI DI MOTOR NYATA !! ----
float RMS_WARN   = 0.15;   // placeholder (samain default simulator), ukur baseline motor
float RMS_DANGER = 0.30;   // placeholder

const int STARTING_CYCLES   = 3;      // 3 x 2dtk = ~6dtk blanking inrush
const int DANGER_COUNT_LIMIT = 3;     // siklus DANGER berturut sebelum auto-trip (debounce)
const unsigned long INTERVAL_MS = 2000;

// ---- Objek ----
WiFiClient        net;
PubSubClient      mqtt(net);
PZEM004Tv30       pzem(Serial2, PZEM_RX, PZEM_TX);   // konstruktor begin Serial2 otomatis
MPU6050           mpu;
#define LCD_ADDR  0x27     // kalau LCD blank/aneh, ganti ke 0x3F lalu reflash
LiquidCrystal_I2C lcd(LCD_ADDR, 20, 4);

// ---- State ----
enum RunState { STOPPED, STARTING, RUNNING };
RunState run_state = STOPPED;
bool     tripped   = false;     // latch proteksi
int      starting_count = 0;
int      danger_count = 0;      // hitung DANGER berturut
unsigned long lastPub = 0;
String   last_cmd_id = "";      // echo ke ack
bool     mpuOk    = false;      // MPU terdeteksi atau belum

// ---- Akumulasi RMS getaran ----
double rms_sumsq = 0;  long rms_n = 0;
double accel_dc  = 1.0;                 // estimasi gravitasi (DC) via EMA
float  g_ax=0, g_ay=0, g_az=0;          // accel terakhir (g)

// ---- prototipe ----
void setRelay(bool on);
void ackCmd(const char* cmd, const char* result);
void updateLCD(float v,float i,float p,float f,float pf,float e,float rms,const char* st);

void setRelay(bool on){ digitalWrite(RELAY_PIN, on ? RELAY_ON : RELAY_OFF); }
float r2(float x){ return roundf(x*100.0f)/100.0f; }

String getTimestamp(){
  struct tm t;
  if(!getLocalTime(&t,100)) return "1970-01-01T00:00:00+07:00";
  char buf[32]; strftime(buf,sizeof(buf),"%Y-%m-%dT%H:%M:%S+07:00",&t);
  return String(buf);
}

// 0=NORMAL 1=WARNING 2=DANGER (worst-of). Arus diblank saat STARTING (inrush).
int evaluate_health(float v, float i, float rms, bool blank_current){
  int lvl = 0;
  if(v > 50.0f){                             // v~0 = PZEM absen/no data -> jangan trip
    if(v < V_LOW_DANGER || v > V_HI_DANGER) lvl = max(lvl,2);
    else if(v < V_LOW_WARN || v > V_HI_WARN) lvl = max(lvl,1);
  }
  if(!blank_current){
    if(i > I_DANGER)      lvl = max(lvl,2);
    else if(i > I_WARN)   lvl = max(lvl,1);
  }
  if(rms > RMS_DANGER)    lvl = max(lvl,2);
  else if(rms > RMS_WARN) lvl = max(lvl,1);
  return lvl;
}

const char* statusText(int health){
  if(tripped)             return "BROKEN";
  if(run_state==STOPPED)  return "MATI";
  if(run_state==STARTING) return "STARTING";
  if(health==2)           return "DANGER";
  if(health==1)           return "WARNING";
  return "NORMAL";
}

void sampleVibration(){
  if(!mpuOk) return;                 // MPU belum ada -> jangan baca (cegah spam I2C error)
  int16_t ax,ay,az;
  mpu.getAcceleration(&ax,&ay,&az);
  g_ax = ax/16384.0f; g_ay = ay/16384.0f; g_az = az/16384.0f;   // skala +/-2g
  float mag = sqrtf(g_ax*g_ax + g_ay*g_ay + g_az*g_az);
  accel_dc = accel_dc*0.99 + mag*0.01;         // DC = gravitasi
  float ac = mag - accel_dc;                   // komponen getaran
  rms_sumsq += (double)ac*ac; rms_n++;
}
float computeRMS(){
  if(rms_n==0) return 0;
  float rms = sqrt(rms_sumsq/rms_n);
  rms_sumsq=0; rms_n=0; return rms;
}

// ACK sesuai struct backend: {cmd_id, cmd, result, status, ts}
void ackCmd(const char* cmd, const char* result){
  JsonDocument d;
  d["cmd_id"]=last_cmd_id;
  d["cmd"]=cmd;
  d["result"]=result;
  d["status"]=statusText(0);
  d["ts"]=getTimestamp();
  char buf[256]; serializeJson(d,buf);
  mqtt.publish(TOPIC_ACK, buf);
  Serial.printf("[ACK] %s -> %s\n", cmd, result);
}

void handleCommand(String cmd){
  cmd.trim(); cmd.toUpperCase();
  if(cmd=="START"){
    if(tripped){ ackCmd("START","BLOCKED: reset dulu (interlock)"); return; }
    if(run_state==STOPPED){ run_state=STARTING; starting_count=0; setRelay(true); ackCmd("START","OK: starting"); }
    else ackCmd("START","IGNORED: sudah jalan");
  } else if(cmd=="CUT"){
    tripped=true; run_state=STOPPED; setRelay(false); ackCmd("CUT","OK: motor cut");
  } else if(cmd=="RESET"){
    if(tripped){ tripped=false; run_state=STOPPED; setRelay(false); ackCmd("RESET","OK: latch lepas, motor MATI"); }
    else ackCmd("RESET","IGNORED: tidak sedang tripped");
  } else ackCmd(cmd.c_str(),"UNKNOWN");
}

// terima payload {"cmd":"START","cmd_id":"..."} atau plain "START"
void onMqtt(char* topic, byte* payload, unsigned int len){
  String msg; for(unsigned int k=0;k<len;k++) msg += (char)payload[k];
  String cmd = msg;
  if(msg.indexOf('{') >= 0){
    JsonDocument d;
    if(!deserializeJson(d,msg)){
      if(d.containsKey("cmd"))    cmd = String((const char*)d["cmd"]);
      if(d.containsKey("cmd_id")) last_cmd_id = String((const char*)d["cmd_id"]);
    }
  }
  handleCommand(cmd);
}

void wifiConnect(){
  WiFi.mode(WIFI_STA); WiFi.begin(SSID,PASS);
  Serial.print("WiFi");
  while(WiFi.status()!=WL_CONNECTED){ delay(400); Serial.print("."); }
  Serial.printf(" OK %s\n", WiFi.localIP().toString().c_str());
}

void mqttReconnect(){
  while(!mqtt.connected()){
    String cid = "esp32-" + String(DEVICE_ID) + "-" + String((uint32_t)ESP.getEfuseMac(),HEX);
    Serial.print("MQTT...");
    if(mqtt.connect(cid.c_str(), MQTT_USER, MQTT_PASS)){
      Serial.println(" OK");
      mqtt.subscribe(TOPIC_COMMAND);     // re-subscribe tiap (re)connect -> fix bug lama
    } else { Serial.printf(" gagal rc=%d\n", mqtt.state()); delay(2000); }
  }
}

void publishStatus(const char* st){
  JsonDocument s;
  s["device_id"]=DEVICE_ID; s["ts"]=getTimestamp(); s["status"]=st;
  char buf[160]; serializeJson(s,buf);
  mqtt.publish(TOPIC_STATUS, buf, true);   // retained
}

void publishAll(){
#if USE_MPU
  if(!mpuOk){ mpu.initialize(); mpuOk = mpu.testConnection(); }   // deteksi + bangunin MPU
  else {
    float _mag = sqrtf(g_ax*g_ax + g_ay*g_ay + g_az*g_az);
    if(_mag < 0.3f) mpu.initialize();   // MPU tidur/reset (mag~0, no gravitasi) -> bangunin lagi
  }
#endif
  float v = pzem.voltage();  if(isnan(v))  v=0;
  float i = pzem.current();  if(isnan(i))  i=0;
  float p = pzem.power();    if(isnan(p))  p=0;
  float f = pzem.frequency();if(isnan(f))  f=0;
  float pf= pzem.pf();       if(isnan(pf)) pf=0;
  float e = pzem.energy();   if(isnan(e))  e=0;
  float rms = computeRMS();

  bool blank = (run_state==STARTING);
  int health = evaluate_health(v, i, rms, blank);

  // Auto-proteksi: DANGER saat RUNNING -> trip SETELAH N siklus berturut (debounce)
  if(run_state==RUNNING && health==2){
    danger_count++;
    if(danger_count >= DANGER_COUNT_LIMIT){
      tripped=true; run_state=STOPPED; setRelay(false);
      ackCmd("AUTO","TRIP: danger beruntun");
      danger_count=0;
    }
  } else {
    danger_count=0;                      // reset kalau sempat kembali aman
  }

  const char* st = statusText(health);

  // ---- telemetry NESTED sesuai kontrak backend ----
  JsonDocument d;
  d["device_id"]=DEVICE_ID;
  d["ts"]=getTimestamp();
  JsonObject L = d["listrik"].to<JsonObject>();
  L["v"]=r2(v); L["i"]=r2(i); L["p"]=r2(p); L["f"]=r2(f); L["pf"]=r2(pf); L["e"]=r2(e);
  JsonObject G = d["getaran"].to<JsonObject>();
  G["ax"]=r2(g_ax); G["ay"]=r2(g_ay); G["az"]=r2(g_az); G["rms"]=r2(rms);
  d["status"]=st;
  char buf[448]; serializeJson(d,buf);
  mqtt.publish(TOPIC_TELEMETRY, buf);

  publishStatus(st);
  updateLCD(v,i,p,f,pf,e,rms,st);
  Serial.printf("[PUB] %s v=%.1f i=%.2f rms=%.3f\n", st, v, i, rms);

  // STARTING -> RUNNING setelah beberapa siklus (efek next cycle)
  if(run_state==STARTING){
    starting_count++;
    if(starting_count>=STARTING_CYCLES) run_state=RUNNING;
  }
}

void updateLCD(float v,float i,float p,float f,float pf,float e,float rms,const char* st){
  char l[21];
  lcd.clear();
  // Baris 0: Tegangan & Arus
  snprintf(l,sizeof(l),"V:%-5.1f I:%.2fA", v, i);   lcd.setCursor(0,0); lcd.print(l);
  // Baris 1: Daya & Power Factor
  snprintf(l,sizeof(l),"P:%-5.0f PF:%.2f", p, pf);  lcd.setCursor(0,1); lcd.print(l);
  // Baris 2: Frekuensi & Energi
  snprintf(l,sizeof(l),"F:%-4.1f E:%.2fkWh", f, e); lcd.setCursor(0,2); lcd.print(l);
  // Baris 3: Status & getaran RMS
  snprintf(l,sizeof(l),"%-8s R:%.3f", st, rms);     lcd.setCursor(0,3); lcd.print(l);
}

void setup(){
  Serial.begin(115200);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, RELAY_OFF);   // PALING AWAL: relay OFF (motor cut) -> fail-safe
  run_state = STOPPED; tripped = false;

  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setClock(100000);                // 100kHz: MPU jarak 50-100cm
#if USE_MPU
  mpu.initialize();
  mpuOk = mpu.testConnection();
  Serial.println(mpuOk ? "MPU OK" : "MPU GAGAL (skip baca sampai MPU tersambung)");
#else
  Serial.println("MPU dinonaktifkan (USE_MPU=0) -> rms=0");
#endif

  lcd.init();
  delay(50);
  lcd.backlight();
  lcd.clear();
  lcd.setCursor(0,0); lcd.print("Boot...");

  wifiConnect();
  configTime(7*3600, 0, "pool.ntp.org", "time.google.com");   // WIB = UTC+7
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqtt);
  mqtt.setBufferSize(512);
}

void loop(){
  if(WiFi.status()!=WL_CONNECTED) wifiConnect();
  if(!mqtt.connected()) mqttReconnect();
  mqtt.loop();

  sampleVibration();
  delay(8);                             // kerapatan sampling getaran

  if(millis()-lastPub >= INTERVAL_MS){
    lastPub = millis();
    publishAll();
  }
}
