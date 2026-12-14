// ===== TES LCD I2C (auto-detect alamat) =====
// Flash: pio run -e test_lcd -t upload   (di ESP yang LCD-nya nyolok)
#include <Arduino.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

#define I2C_SDA 21
#define I2C_SCL 22

LiquidCrystal_I2C* lcd = nullptr;
byte lcdAddr = 0;
unsigned long t = 0; int c = 0;

byte scanI2C(){
  Serial.println("=== I2C scan ===");
  byte found = 0, lcd_a = 0;
  for(byte a = 1; a < 127; a++){
    Wire.beginTransmission(a);
    if(Wire.endTransmission() == 0){
      Serial.printf("  0x%02X", a);
      if(a==0x27 || a==0x3F){ Serial.print("  <- LCD"); lcd_a = a; }
      if(a==0x68 || a==0x69)  Serial.print("  <- MPU");
      Serial.println();
      found++;
    }
  }
  Serial.printf("  total: %d device\n", found);
  if(found == 0) Serial.println("  KOSONG -> cek wiring SDA(21)/SCL(22)/VCC/GND");
  Serial.println("================");
  return lcd_a;
}

void setup(){
  Serial.begin(115200);
  delay(300);
  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setClock(100000);

  lcdAddr = scanI2C();
  if(lcdAddr == 0){
    Serial.println(">> LCD TIDAK KETEMU di bus I2C. Tes berhenti.");
    Serial.println(">> Cek: SDA->21, SCL->22, VCC, GND, dan backlight nyala/nggak.");
    return;
  }

  Serial.printf(">> LCD ketemu di 0x%02X -> init...\n", lcdAddr);
  lcd = new LiquidCrystal_I2C(lcdAddr, 20, 4);
  lcd->init();
  delay(50);
  lcd->backlight();
  lcd->clear();
  lcd->setCursor(0,0); lcd->print("LCD I2C OK");
  lcd->setCursor(0,1); lcd->print("Alamat: 0x"); lcd->print(lcdAddr, HEX);
  lcd->setCursor(0,2); lcd->print("Despro Motor UMJ");

  Serial.println(">> Teks dikirim ke LCD. Kalau LCD BLANK padahal alamat ketemu:");
  Serial.println("   - putar TRIMPOT kontras (potensio biru di belakang LCD)");
  Serial.println("   - atau 3.3V kurang kuat buat kontras -> coba 5V");
}

void loop(){
  if(lcd && millis()-t >= 1000){
    t = millis(); c++;
    lcd->setCursor(0,3); lcd->print("Hitung: "); lcd->print(c); lcd->print("   ");
    Serial.printf("hitung=%d (kalau LCD jalan, baris 4 naik)\n", c);
  }
}
