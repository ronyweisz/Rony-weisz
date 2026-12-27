#pragma once
#include <Arduino.h>
#include <SPI.h>

// Board 3.1: one MCP4251-502E/P (U5, dual 5 kOhm, 8-bit, SPI) for both TENS
// intensity channels, and GPIO2 for the TENS 9 V supply.
//   Wiper 0 = channel 1, wiper 1 = channel 2. B -> pot pin 1, W -> pot pin 2.
// Wiper code 0 = W at B = minimum intensity. Code 256 = ~5 kOhm = maximum.
// Levels stay 0-128, as in the dashboard. One level is two wiper codes.
//
// Safety:
// * GPIO2 drives the TENS 9 V switch and the MCP4251 SHDN pin together. While
//   it is low the TENS has no supply and W is shorted to B on both channels.
//   begin() raises it only after both wipers were written 0 and read back.
//   JP4 bypasses the 9 V switch, so it must stay open.
// * Every write is read back. A mismatch drops GPIO2, writes 0 to both
//   channels, latches a fault and refuses further levels until a restart.
// * Increases are ramped (one level per kRampMs). Decreases are immediate.
namespace IntensityPot {
constexpr int kSck = 17, kMosi = 13, kMiso = 33, kCs = 32;
constexpr int kTensEnable = 2;
constexpr uint8_t kChannels = 2;
constexpr uint8_t kMaxLevel = 128;   // Lower this to cap the maximum intensity.
                                     // Use 64 if a 10 kOhm MCP4251-103 is fitted.
constexpr uint32_t kRampMs = 20;     // 0 -> 128 takes about 2.6 s.
constexpr uint32_t kSpiHz = 1000000;

SPIClass bus(HSPI);
uint8_t current[kChannels] = {0, 0};
uint8_t target[kChannels] = {0, 0};
bool ready = false, fault = false;
uint32_t lastStepMs = 0;

uint16_t transfer16(uint16_t word) {
  bus.beginTransaction(SPISettings(kSpiHz, MSBFIRST, SPI_MODE0));
  digitalWrite(kCs, LOW);
  const uint16_t reply = bus.transfer16(word);
  digitalWrite(kCs, HIGH);
  bus.endTransaction();
  return reply;
}

// Command frame: AD3..AD0 (wiper), C1..C0 (00 write, 11 read), D9..D0.
void write(uint8_t channel, uint8_t level) {
  transfer16(uint16_t(channel) << 12 | uint16_t(level) * 2);
}

bool writeVerified(uint8_t channel, uint8_t level) {
  write(channel, level);
  const uint16_t reply = transfer16(uint16_t(channel) << 12 | 0x0C00 | 0x03FF);
  // Bit 9 is high for a valid command, so a data line stuck low cannot pass as 0.
  return (reply & 0x03FF) == (0x0200 | uint16_t(level) * 2);
}

void latchFault(const char *reason) {
  digitalWrite(kTensEnable, LOW);
  fault = true;
  ready = false;
  for (uint8_t ch = 0; ch < kChannels; ++ch) {
    write(ch, 0);  // Best effort, without read-back.
    current[ch] = target[ch] = 0;
  }
  Serial.print("POT FAULT, TENS supply off: ");
  Serial.println(reason);
}

void begin() {
  pinMode(kTensEnable, OUTPUT);
  digitalWrite(kTensEnable, LOW);
  pinMode(kCs, OUTPUT);
  digitalWrite(kCs, HIGH);
  bus.begin(kSck, kMiso, kMosi, -1);
  for (uint8_t ch = 0; ch < kChannels; ++ch) write(ch, 0);  // Leave mid-scale at once.
  for (uint8_t ch = 0; ch < kChannels; ++ch) {
    if (!writeVerified(ch, 0)) {
      latchFault(ch == 0 ? "CH1 no read-back at start; check U5 and 3V3"
                         : "CH2 no read-back at start; check U5 and 3V3");
      return;
    }
  }
  digitalWrite(kTensEnable, HIGH);
  ready = true;
  Serial.println("POT ready, both channels 0, TENS supply on");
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
