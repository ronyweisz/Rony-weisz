// Runs on a computer against a simulated MCP4251. See README.md in this folder.
#include "../imu_bridge_v3_1/intensity_pot.h"
#include <cassert>

int pins[40];
uint32_t fakeMs = 0;
FakeSerial Serial;
int wiper[2];
bool tensWasOn, onWithoutZero;
int stuck = -1;  // -1 working, else the level that the data line is stuck at.

void digitalWrite(int pin, int level) {
  pins[pin] = level;
  if (pin == IntensityPot::kTensEnable && level) {
    tensWasOn = true;
    if (wiper[0] || wiper[1]) onWithoutZero = true;
  }
}

uint16_t SPIClass::transfer16(uint16_t word) {
  assert(pins[IntensityPot::kCs] == LOW);
  const int channel = word >> 12, command = (word >> 10) & 3;
  assert(channel < 2);
  if (stuck >= 0) return stuck ? 0xFFFF : 0;
  if (command == 0) wiper[channel] = word & 0x1FF;
  return command == 3 ? uint16_t(0xFE00 | wiper[channel]) : 0xFFFF;
}

void powerUp(int line) {
  using namespace IntensityPot;
  stuck = line;
  wiper[0] = wiper[1] = 128;  // The chip starts at mid-scale.
  pins[kTensEnable] = 0;
  tensWasOn = onWithoutZero = ready = fault = false;
  begin();
}

int main() {
  using namespace IntensityPot;
  for (int line : {0, 1}) {  // No chip: the TENS supply never turns on.
    powerUp(line);
    assert(fault && !ready && !tensWasOn && !setTarget(0, 1));
  }
  powerUp(-1);
  assert(ready && pins[kTensEnable] == HIGH && !onWithoutZero && !wiper[0] && !wiper[1]);

  assert(setTarget(0, 128) && setTarget(1, 10) && !setTarget(2, 1));
  const uint32_t start = fakeMs;
  for (int last = 0; !settled(); ++fakeMs) {
    update();
    assert(wiper[0] - last <= 2);
    last = wiper[0];
  }
  assert(wiper[0] == 256 && wiper[1] == 20 && fakeMs - start >= 127 * kRampMs);
  allOff();
  update();
  assert(!wiper[0] && !wiper[1]);  // Down at once.

  setTarget(1, 5);
  fakeMs += kRampMs;
  stuck = 0;
  update();
  assert(fault && pins[kTensEnable] == LOW && !setTarget(1, 5));
  puts("intensity_pot: OK");
}
