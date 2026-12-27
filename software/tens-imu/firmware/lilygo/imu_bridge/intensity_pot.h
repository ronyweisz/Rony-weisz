#pragma once
#include <Arduino.h>
#include <SPI.h>

// Two MCP4131-502 (single 5 kOhm, 7-bit, SPI), one per TENS intensity channel.
// Each original pot is wired as a rheostat between its pin 1 and pin 2
// (pin 2 and pin 3 shorted). 0 Ohm = minimum intensity.
//   On each chip: P0B (7) -> pot pin 1, P0W (6) -> pot pin 2, P0A (5) open.
// Code 0 = wiper at B = minimum intensity. Code 128 = ~5 kOhm = maximum.
//
// Bus: shared SCK and SDI/SDO, separate CS per chip. The MCP4131 has one
// multiplexed SDI/SDO pin, so the ESP32 MOSI goes through a 4.7 kOhm resistor
// to that line and GPIO37 (MISO) connects to it directly. This lets every
// write be read back.
//
// Safety:
// * The MCP4131 powers up at mid-scale (code 64, about half intensity) and has
//   no shutdown pin. begin() writes 0 to both chips first thing in setup().
//   Turn the TENS on only after the LILYGO is running and "POT ready" appears.
// * Every write is read back. A mismatch writes 0 to both chips, latches a
//   fault and refuses further levels until the board restarts.
// * Increases are ramped (one step per kRampMs). Decreases are immediate.
namespace IntensityPot {
constexpr int kSck = 13, kMosi = 21, kMiso = 37;
constexpr int kCs[] = {22, 17};      // Channel 1, channel 2.
constexpr uint8_t kChannels = 2;
constexpr uint8_t kMaxLevel = 128;   // Lower this to cap the maximum intensity.
constexpr uint32_t kRampMs = 20;     // 0 -> 128 takes about 2.6 s.
constexpr uint32_t kSpiHz = 200000;  // Reads on the shared SDI/SDO pin: max 250 kHz.

SPIClass bus(HSPI);
uint8_t current[kChannels] = {0, 0};
uint8_t target[kChannels] = {0, 0};
bool ready = false, fault = false;
uint32_t lastStepMs = 0;

uint16_t transfer16(uint8_t channel, uint16_t word) {
  bus.beginTransaction(SPISettings(kSpiHz, MSBFIRST, SPI_MODE0));
  digitalWrite(kCs[channel], LOW);
  const uint16_t reply = bus.transfer16(word);
  digitalWrite(kCs[channel], HIGH);
  bus.endTransaction();
  return reply;
}

// Command frame: AD3..AD0 (0 = wiper 0), C1..C0 (00 write, 11 read), D9..D0.
bool writeVerified(uint8_t channel, uint8_t level) {
  transfer16(channel, level);
  const uint16_t readBack = transfer16(channel, 0x0C00 | 0x03FF) & 0x01FF;
  return readBack == level;
}

void latchFault(const char *reason) {
  fault = true;
  ready = false;
  for (uint8_t ch = 0; ch < kChannels; ++ch) {
    transfer16(ch, 0);  // Best effort, without read-back.
    current[ch] = target[ch] = 0;
  }
  Serial.print("POT FAULT ");
  Serial.println(reason);
}

void begin() {
  for (int cs : kCs) {
    pinMode(cs, OUTPUT);
    digitalWrite(cs, HIGH);
  }
  bus.begin(kSck, kMiso, kMosi, -1);
  for (uint8_t ch = 0; ch < kChannels; ++ch) transfer16(ch, 0);  // Leave mid-scale at once.
  for (uint8_t ch = 0; ch < kChannels; ++ch) {
    if (!writeVerified(ch, 0)) {
      latchFault(ch == 0 ? "CH1 no read-back at start; check wiring and 3V3"
                         : "CH2 no read-back at start; check wiring and 3V3");
      return;
    }
  }
  ready = true;
  Serial.println("POT ready, both channels 0");
}

bool setTarget(uint8_t channel, uint8_t level) {
  if (!ready || channel >= kChannels) return false;
  target[channel] = min(level, kMaxLevel);
  return true;
}

void allOff() {
  for (uint8_t ch = 0; ch < kChannels; ++ch) target[ch] = 0;
}

bool settled() {
  for (uint8_t ch = 0; ch < kChannels; ++ch)
    if (current[ch] != target[ch]) return false;
  return true;
}

void update() {
  if (!ready) return;
  const uint32_t now = millis();
  const bool stepUp = now - lastStepMs >= kRampMs;
  bool stepped = false;
  for (uint8_t ch = 0; ch < kChannels; ++ch) {
    uint8_t next = current[ch];
    if (target[ch] < next) next = target[ch];
    else if (target[ch] > next && stepUp) { next = next + 1; stepped = true; }
    if (next == current[ch]) continue;
    if (!writeVerified(ch, next)) {
      latchFault(ch == 0 ? "CH1 read-back mismatch" : "CH2 read-back mismatch");
      return;
    }
    current[ch] = next;
  }
  if (stepped) lastStepMs = now;
}

void printStatus() {
  Serial.printf("POT %s CH1 %u/%u CH2 %u/%u (current/target, max %u)\n",
                fault ? "FAULT" : ready ? "ready" : "off",
                current[0], target[0], current[1], target[1], kMaxLevel);
}
} // namespace IntensityPot
