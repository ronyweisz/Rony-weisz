#pragma once
// BNO08x over I2C: angles, acceleration and angular velocity at 100 Hz.
// Compiled only when IMU_OVER_I2C is 1. Needs the "Adafruit BNO08x" library
// and jumpers JP1, JP2 and JP3 in position 1-2.
#include <Arduino.h>
#include <Wire.h>
#include <Adafruit_BNO08x.h>
#include "imu_frames.h"

namespace ImuI2c {
constexpr int kSda = 21, kScl = 22, kInterrupt = 38, kReset = 15;
constexpr uint32_t kClockHz = 400000;
constexpr uint32_t kReportUs = 10000;
constexpr uint32_t kMaxAgeMs = 50;  // Older acceleration or gyro is marked invalid.

Adafruit_BNO08x sensor(kReset);
ImuFrames::Sample latest;
uint32_t accelMs = 0, gyroMs = 0;
bool haveAccel = false, haveGyro = false, haveSample = false, ready = false;
uint32_t decodeErrors = 0;

// One I2C packet can carry several reports. The library's getSensorEvent()
// keeps only the last one, so this handler receives every report directly.
void onReport(void *, sh2_SensorEvent_t *event) {
  sh2_SensorValue_t value;
  if (sh2_decodeSensorEvent(&value, event) != SH2_OK) {
    ++decodeErrors;
    return;
  }
  const uint32_t now = millis();
  if (value.sensorId == SH2_ACCELEROMETER) {
    constexpr float kMg = 1000.0f / 9.80665f;
    latest.accel[0] = ImuFrames::toInt16(value.un.accelerometer.x * kMg);
    latest.accel[1] = ImuFrames::toInt16(value.un.accelerometer.y * kMg);
    latest.accel[2] = ImuFrames::toInt16(value.un.accelerometer.z * kMg);
    accelMs = now;
    haveAccel = true;
  } else if (value.sensorId == SH2_GYROSCOPE_CALIBRATED) {
    constexpr float kDecidegrees = 1800.0f / 3.14159265f;
    latest.gyro[0] = ImuFrames::toInt16(value.un.gyroscope.x * kDecidegrees);
    latest.gyro[1] = ImuFrames::toInt16(value.un.gyroscope.y * kDecidegrees);
    latest.gyro[2] = ImuFrames::toInt16(value.un.gyroscope.z * kDecidegrees);
    gyroMs = now;
    haveGyro = true;
  } else if (value.sensorId == SH2_GAME_ROTATION_VECTOR) {
    const auto &q = value.un.gameRotationVector;
    ImuFrames::anglesFromQuaternion(q.real, q.i, q.j, q.k, latest);
    latest.index = value.sequence;
    latest.accelValid = haveAccel && now - accelMs <= kMaxAgeMs;
    latest.gyroValid = haveGyro && now - gyroMs <= kMaxAgeMs;
    haveSample = true;
  }
}

bool enableReports() {
  return sensor.enableReport(SH2_ACCELEROMETER, kReportUs) &&
         sensor.enableReport(SH2_GYROSCOPE_CALIBRATED, kReportUs) &&
         sensor.enableReport(SH2_GAME_ROTATION_VECTOR, kReportUs);
}

void begin() {
  pinMode(kInterrupt, INPUT);  // GPIO38 has no internal pull-up.
  Wire.begin(kSda, kScl, kClockHz);
  for (uint8_t address : {0x4B, 0x4A}) {
    if (!sensor.begin_I2C(address, &Wire)) continue;
    sh2_setSensorCallback(onReport, nullptr);
    sensor.wasReset();  // Clears the reset that begin_I2C() itself caused.
    ready = enableReports();
    break;
  }
  Serial.println(ready ? "IMU ready over I2C" : "ERROR IMU not found over I2C; check JP1-JP3");
}

// Returns true once for every new orientation sample.
bool read(ImuFrames::Sample &sample) {
  if (!ready || digitalRead(kInterrupt) != LOW) return false;
  sh2_service();
  if (sensor.wasReset()) enableReports();
  if (!haveSample) return false;
  haveSample = false;
  sample = latest;
  return true;
}
} // namespace ImuI2c
