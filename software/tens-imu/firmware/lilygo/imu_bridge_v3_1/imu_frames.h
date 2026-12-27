#pragma once
// Sensor packets in, BLE frames out. Plain C++ without Arduino, so that
// ../tests/imu_frames_test.cpp can run it on a computer.
#include <math.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

namespace ImuFrames {

struct Sample {
  uint8_t index = 0;                      // Sensor counter, wraps at 255.
  int16_t yaw = 0, pitch = 0, roll = 0;   // 0.01 degree.
  int16_t accel[3] = {0, 0, 0};           // X, Y, Z in mg, gravity included.
  int16_t gyro[3] = {0, 0, 0};            // X, Y, Z in 0.1 degree/s.
  bool accelValid = false, gyroValid = false;
};

constexpr size_t kRvcPacketSize = 19;
constexpr size_t kFrameSize = 20;  // Fits a notification at the default BLE MTU.

inline int16_t readInt16(const uint8_t *p) {
  return int16_t(uint16_t(p[1]) << 8 | p[0]);
}

inline void writeLittleEndian(uint8_t *p, uint32_t value, size_t bytes) {
  for (size_t i = 0; i < bytes; ++i) p[i] = uint8_t(value >> (8 * i));
}

// Collects UART-RVC bytes: AA AA, index, yaw, pitch, roll, accel X/Y/Z,
// three more bytes, checksum. BNO08X datasheet v1.16, section 1.2.5.2.
class RvcParser {
 public:
  uint32_t checksumErrors = 0;

  // Returns true when `value` completes a valid packet.
  bool push(uint8_t value, Sample &sample) {
    if (position_ < 2) {
      position_ = value == 0xAA ? position_ + 1 : 0;
      return false;
    }
    packet_[position_++] = value;
    if (position_ < kRvcPacketSize) return false;
    position_ = 0;
    uint8_t checksum = 0;
    for (size_t i = 2; i < 18; ++i) checksum += packet_[i];
    if (checksum != packet_[18]) {
      ++checksumErrors;
      return false;
    }
    sample = Sample();
    sample.index = packet_[2];
    sample.yaw = readInt16(packet_ + 3);
    sample.pitch = readInt16(packet_ + 5);
    sample.roll = readInt16(packet_ + 7);
    for (size_t axis = 0; axis < 3; ++axis)
      sample.accel[axis] = readInt16(packet_ + 9 + 2 * axis);
    sample.accelValid = true;
    return true;
  }

 private:
  uint8_t packet_[kRvcPacketSize] = {};
  size_t position_ = 0;
};

inline int16_t toInt16(float value) {
  if (!(value > -32767.0f)) return -32767;
  if (value > 32767.0f) return 32767;
  return int16_t(lroundf(value));
}

// Angles with the UART-RVC meaning, from the I2C game rotation vector.
// In the RVC example of the datasheet the acceleration is proportional to
// (-sin roll * cos pitch, sin pitch, cos roll * cos pitch), so pitch turns
// about the X axis of the acceleration and roll about its Y axis.
inline void anglesFromQuaternion(float w, float x, float y, float z, Sample &sample) {
  constexpr float kCentidegrees = 18000.0f / 3.14159265f;
  float sinPitch = 2 * (y * z + w * x);
  if (sinPitch > 1) sinPitch = 1;
  if (sinPitch < -1) sinPitch = -1;
  sample.pitch = toInt16(asinf(sinPitch) * kCentidegrees);
  sample.roll = toInt16(atan2f(2 * (w * y - x * z), 1 - 2 * (x * x + y * y)) * kCentidegrees);
  sample.yaw = toInt16(atan2f(2 * (w * z - x * y), 1 - 2 * (x * x + z * z)) * kCentidegrees);
}

// Version 1, characteristic ...321...: unchanged from imu_bridge.
inline void packAngles(uint8_t (&frame)[kFrameSize], uint32_t ms, const Sample &sample,
                       uint32_t missing, uint32_t errors) {
  frame[0] = 1;
  writeLittleEndian(frame + 1, ms, 4);
  frame[5] = sample.index;
  writeLittleEndian(frame + 6, uint16_t(sample.yaw), 2);
  writeLittleEndian(frame + 8, uint16_t(sample.pitch), 2);
  writeLittleEndian(frame + 10, uint16_t(sample.roll), 2);
  writeLittleEndian(frame + 12, missing, 4);
  writeLittleEndian(frame + 16, errors, 4);
}

// Version 2, characteristic ...324...: acceleration and angular velocity.
// ms and index equal those of the angle frame made from the same sample.
inline void packMotion(uint8_t (&frame)[kFrameSize], uint32_t ms, const Sample &sample) {
  frame[0] = 2;
  writeLittleEndian(frame + 1, ms, 4);
  frame[5] = sample.index;
  for (size_t axis = 0; axis < 3; ++axis) {
    writeLittleEndian(frame + 6 + 2 * axis, uint16_t(sample.accel[axis]), 2);
    writeLittleEndian(frame + 12 + 2 * axis, uint16_t(sample.gyro[axis]), 2);
  }
  frame[18] = uint8_t((sample.accelValid ? 1 : 0) | (sample.gyroValid ? 2 : 0));
  frame[19] = 0;
}
} // namespace ImuFrames
