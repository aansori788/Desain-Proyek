# Referensi Sensor MPU-6050 (GY-521)

## Datasheet resmi (TDK/InvenSense, Rev 3.4)
- PDF: https://product.tdk.com/system/files/dam/doc/product/sensor/mortion-inertial/imu/data_sheet/mpu-6000-datasheet1.pdf
- Halaman produk: https://invensense.tdk.com/?p=559
- Status: EOL, pengganti ICM-42670-P (modul GY-521 masih umum dijual)

## Spesifikasi kunci
| Parameter | Nilai |
|---|---|
| Tipe | 6-axis IMU: 3-axis accel + 3-axis gyro + DMP |
| Tegangan chip VDD | 2,375 - 3,46 V (modul GY-521 ada LDO -> input 3-5V) |
| Antarmuka | I2C, s/d 400 kHz |
| Alamat I2C | 0x68 (AD0=0) / 0x69 (AD0=1) |
| ADC | 16-bit |
| Rentang accel | +/-2, +/-4, +/-8, +/-16 g |
| Sensitivitas accel (+/-2g) | 16384 LSB/g |
| Rentang gyro | +/-250 ... +/-2000 derajat/s |
| Suhu operasi | -40 ... +85 C |
| Arus operasi | ~3,9 mA (accel+gyro aktif); sleep uA-an |
| Package chip | QFN-24 4x4x0,9 mm |

## Pinout modul GY-521
VCC, GND, SCL, SDA, XDA, XCL, AD0, INT.
Dipakai: VCC, GND, SDA, SCL, AD0. XDA/XCL/INT -> nganggur.

## Rangkaian listrik (koneksi ke ESP32)
| MPU-6050 | ESP32 | Keterangan |
|---|---|---|
| VCC | 3V3 | power (modul tahan 3-5V, tapi pakai 3.3V biar bus I2C bersih) |
| GND | GND | ground bersama |
| SDA | GPIO21 | I2C data |
| SCL | GPIO22 | I2C clock |
| AD0 | GND | kunci alamat 0x68 |

## Komponen di dalam modul GY-521 (sudah onboard, tak perlu tambah)
- LDO regulator 3.3V (makanya VCC bisa 3-5V)
- Pull-up resistor ~4.7k pada SDA & SCL (ke rail 3.3V modul)
- Kapasitor bypass/decoupling
- Catatan: karena pull-up ke 3.3V, JANGAN beri VCC modul lain (LCD) 5V di bus
  I2C yang sama -> tegangan bus keangkat >3.6V, bahaya buat GPIO ESP32.

## Catatan pemasangan
- Clock I2C 100kHz (kabel sensor jauh 50-100cm dari panel).
- Pasang rigid di bodi motor dekat bearing, arah radial (lihat catatan pemasangan).
- Kalibrasi offset (buang bias) sebelum pakai, seperti di jurnal referensi.
