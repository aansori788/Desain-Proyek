// ===== TES MPU + RMS + SCAN I2C (standalone) =====
// Flash lewat env: test_mpu  ->  pio run -e test_mpu -t upload
#include <Arduino.h>
#include <Wire.h>
#include <MPU6050.h>
#include <math.h>

#define I2C_SDA 21
#define I2C_SCL 22

MPU6050 mpu;
double rms_sumsq = 0; long rms_n = 0;
double accel_dc = 1.0;
unsigned long lastPrint = 0;
bool mpuOk = false;

void scanI2C(){
  Serial.println("=== I2C scan ===");
  byte n = 0;
  for(byte a = 1; a < 127; a++){
    Wire.beginTransmission(a);
    if(Wire.endTransmission() == 0){
      Serial.printf("  device di 0x%02X", a);
      if(a==0x68 || a==0x69) Serial.print("  <- MPU6050");
      if(a==0x27 || a==0x3F) Serial.print("  <- LCD I2C");
      Serial.println();
      n++;
    }
  }
  Serial.printf("  total: %d device\n", n);
  if(n==0) Serial.println("  (kosong -> cek wiring SDA/SCL/VCC/GND & pull-up)");
  Serial.println("================");
}

void setup(){
  Serial.begin(115200);
  delay(300);
  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setClock(100000);
  scanI2C();                               // <- lihat alamat MPU & LCD di sini
  mpu.initialize();
  mpuOk = mpu.testConnection();
  Serial.println(mpuOk ? "MPU OK (0x68 nyambung)" : "MPU GAGAL - cek wiring/alamat/AD0");
  Serial.println("Goyang/ketuk MPU -> lihat rms naik. Diam -> rms ~0");
}

void loop(){
  if(mpuOk){
    int16_t ax,ay,az;
    mpu.getAcceleration(&ax,&ay,&az);
    float gx=ax/16384.0f, gy=ay/16384.0f, gz=az/16384.0f;
    float mag=sqrtf(gx*gx+gy*gy+gz*gz);
    accel_dc = accel_dc*0.99 + mag*0.01;   // DC = gravitasi
    float acc = mag - accel_dc;            // komponen getaran
    rms_sumsq += (double)acc*acc; rms_n++;

    if(millis()-lastPrint >= 500){
      lastPrint = millis();
      float rms = rms_n ? sqrt(rms_sumsq/rms_n) : 0;
      rms_sumsq=0; rms_n=0;
      Serial.printf("ax=%+.3f ay=%+.3f az=%+.3f g | RMS=%.4f g\n", gx,gy,gz, rms);
    }
  }
  delay(8);
}
