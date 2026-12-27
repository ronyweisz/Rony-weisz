// Runs on a computer, without a board. See README.md in this folder.
#include "../imu_bridge_v3_1/imu_frames.h"
#include <cassert>
#include <cstdio>
#include <cstdlib>
using namespace ImuFrames;

// Complete example message from the BNO08X datasheet v1.16, section 1.2.5.2.
const uint8_t example[] = {0xAA, 0xAA, 0xDE, 0x01, 0x00, 0x92, 0xFF, 0x25, 0x08, 0x8D,
                           0xFE, 0xEC, 0xFF, 0xD1, 0x03, 0x00, 0x00, 0x00, 0xE7};

bool feed(RvcParser &parser, const uint8_t *bytes, size_t count, Sample &sample) {
  bool complete = false;
  for (size_t i = 0; i < count; ++i) complete = parser.push(bytes[i], sample);
  return complete;
}

int main() {
  RvcParser parser;
  Sample s;
  assert(!parser.push(0x12, s));  // Noise before a header.
  assert(feed(parser, example, sizeof(example), s));
  assert(s.index == 222 && s.yaw == 1 && s.pitch == -110 && s.roll == 2085);
  assert(s.accel[0] == -371 && s.accel[1] == -20 && s.accel[2] == 977);
  assert(s.accelValid && !s.gyroValid);

  uint8_t broken[sizeof(example)];
  memcpy(broken, example, sizeof(example));
  broken[10] ^= 1;
  assert(!feed(parser, broken, sizeof(broken), s) && parser.checksumErrors == 1);
  assert(feed(parser, example, sizeof(example), s));

  // Version 1 must stay byte for byte what imu_bridge sends today.
  uint8_t frame[kFrameSize];
  packAngles(frame, 0x01020304, s, 5, 6);
  const uint8_t v1[] = {1, 4, 3, 2, 1, 0xDE, 0x01, 0x00, 0x92, 0xFF, 0x25, 0x08,
                        5, 0, 0, 0, 6, 0, 0, 0};
  assert(!memcmp(frame, v1, sizeof(v1)));

  s.gyro[0] = -1234;
  s.gyro[2] = 20000;
  s.gyroValid = true;
  packMotion(frame, 0x01020304, s);
  const uint8_t v2[] = {2, 4, 3, 2, 1, 0xDE, 0x8D, 0xFE, 0xEC, 0xFF, 0xD1, 0x03,
                        0x2E, 0xFB, 0, 0, 0x20, 0x4E, 3, 0};
  assert(!memcmp(frame, v2, sizeof(v2)));

  // I2C angles: build a quaternion from known yaw, pitch and roll (turns about
  // Z, then X, then Y) and get the same angles back.
  const float d = 3.14159265f / 180;
  for (int yaw = -170; yaw <= 170; yaw += 34)
    for (int pitch = -80; pitch <= 80; pitch += 20)
      for (int roll = -170; roll <= 170; roll += 34) {
        const float cz = cosf(yaw * d / 2), sz = sinf(yaw * d / 2);
        const float cx = cosf(pitch * d / 2), sx = sinf(pitch * d / 2);
        const float cy = cosf(roll * d / 2), sy = sinf(roll * d / 2);
        const float w = cz * cx, x = cz * sx, y = sz * sx, z = sz * cx;  // Z then X.
        anglesFromQuaternion(w * cy - y * sy, x * cy - z * sy, w * sy + y * cy, x * sy + z * cy, s);
        assert(abs(s.yaw - yaw * 100) <= 3 && abs(s.pitch - pitch * 100) <= 3 &&
               abs(s.roll - roll * 100) <= 3);
      }

  // The datasheet example: gravity predicted from its angles points along its
  // acceleration, which fixes which axis pitch and roll turn about.
  const float p = -1.10f * d, r = 20.85f * d;
  const float g[] = {-sinf(r) * cosf(p), sinf(p), cosf(r) * cosf(p)}, a[] = {-371, -20, 977};
  const float length = sqrtf(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
  for (int i = 0; i < 3; ++i) assert(fabsf(a[i] / length - g[i]) < 0.002f);
  puts("imu_frames: OK");
}
