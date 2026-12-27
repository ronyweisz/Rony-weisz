#include <Arduino.h>
#include <BLEDevice.h>
#include <LittleFS.h>
#include <BLE2902.h>
#include <atomic>
#include "angle_display.h"
#include "intensity_pot.h"

// LILYGO/TTGO T-Display (classic ESP32) UART bridge for a BNO08x in UART-RVC
// mode. Connect sensor TX to the ESP32 RX pin defined below.
// Host telemetry is BLE notify only.

namespace {
constexpr int kImuRxPin = 33;
constexpr uint32_t kImuBaud = 115200;
constexpr char serviceId[] = "980fc320-99a6-45dd-a1ef-80531b125b50";
constexpr char sampleId[] = "980fc321-99a6-45dd-a1ef-80531b125b50";
constexpr char commandId[] = "980fc322-99a6-45dd-a1ef-80531b125b50";
constexpr int kUpPin = 25;
constexpr int kDownPin = 26;
constexpr int kServoPin = 27;
constexpr int kServoStep = 10;
constexpr int kServoLimit = 150;
constexpr int kServoResolution = 16;
int servoAngle = 90;
bool servoReady = false;

void writeServoAngle() {
  const uint32_t pulseUs = 1000 + servoAngle * 1000 / 180;
  ledcWrite(kServoPin, (pulseUs * (1UL << kServoResolution) + 10000) / 20000);
}
constexpr uint32_t kPressMs = 100;
constexpr uint32_t kReleaseMs = 100;
constexpr int kHomePresses = 47;
std::atomic<uint32_t> pendingCommand{0}, lastCompleted{0};
std::atomic<uint8_t> pendingTarget{0};
BLECharacteristic *commandResult;
std::atomic<bool> commandBusy{false};
BLECharacteristic *samples;
// Intensity commands from BLE: 'I' + id(3) + channel + level, 'O' + id(3) = both 0.
std::atomic<uint32_t> potRequest{0};
std::atomic<uint8_t> potChannel{0}, potLevel{0};

constexpr size_t kLogCapacity = 3200;
constexpr uint32_t kRunMs = 30000;
constexpr uint32_t kSensorTimeoutMs = 100;
constexpr char kRecordingPath[] = "/latest.csv";
struct LogRow {
  uint32_t ms;
  int16_t pitch;
  uint8_t targetHz;
  uint8_t assumedHz;
  int8_t step;
};
LogRow logRows[kLogCapacity];
size_t logCount = 0;
std::atomic<bool> recording{false};
bool storageReady = false, havePitch = false, zeroSet = false;
int assumedIndex = -1;
int16_t pitchCd = 0, zeroCd = 0;
uint32_t lastPitchMs = 0, runStarted = 0, edgeMs = 0;
int localPin = 0, localDirection = 0;
bool localHigh = false, autoFrequency = false;
const char *stopRecordingReason = nullptr;

int indexToHz(int index) {
  return index < 0 ? 0 : index < 20 ? index + 1 : 20 + 5 * (index - 19);
}

int pitchToIndex(int relativePitch) {
  const int angle = constrain(relativePitch, -6000, 9000);
  // Six downward steps over 60 degrees, sixteen upward steps over 90 degrees.
  if (angle < 0) return 31 - (-angle + 500) / 1000;
  return 31 + (angle * 16 + 4500) / 9000;
}

void logLocal(uint32_t now, int target, int direction) {
  if (!recording || logCount >= kLogCapacity) return;
  logRows[logCount++] = {now - runStarted, pitchCd, uint8_t(indexToHz(target)),
                        uint8_t(indexToHz(assumedIndex)), int8_t(direction)};
}

void finishLocal(const char *reason) {
  stopRecordingReason = nullptr;
  Serial.println(reason);
  auto file = LittleFS.open("/latest.tmp", "w");
  if (!file) {
    Serial.println("ERROR opening recording");
    recording = false;
    return;
  }
  bool ok = file.println("elapsed_ms,pitch_cd,target_hz,assumed_hz,step_gpio_start,zero_pitch_cd") > 0;
  for (size_t i = 0; i < logCount && ok; ++i) {
    const auto &row = logRows[i];
    char line[72];
    const int length = snprintf(line, sizeof(line), "%lu,%d,%u,%u,%d,%d\n",
      static_cast<unsigned long>(row.ms), row.pitch, unsigned(row.targetHz),
      unsigned(row.assumedHz), row.step, zeroCd);
    ok = length > 0 && size_t(length) < sizeof(line) &&
         file.write(reinterpret_cast<const uint8_t *>(line), length) == size_t(length);
  }
  file.close();
  ok = ok && LittleFS.rename("/latest.tmp", kRecordingPath);
  if (!ok) LittleFS.remove("/latest.tmp");
  Serial.println(ok ? "SAVED latest.csv" : "ERROR saving recording");
  recording = false;
}

void updateLocal() {
  const uint32_t now = millis();
  const bool stale = !havePitch || now - lastPitchMs > kSensorTimeoutMs;
  if (stale) autoFrequency = false;
  if (recording && !stopRecordingReason && (stale || now - runStarted >= kRunMs))
    stopRecordingReason = stale ? "STOP IMU timeout" : "STOP time limit";
  if (stopRecordingReason && !localHigh) {
    finishLocal(stopRecordingReason);
    return;
  }
  if (localPin) {
    if (localHigh && now - edgeMs >= kPressMs) {
      digitalWrite(localPin, LOW);
      assumedIndex += localDirection;
      localHigh = false;
      edgeMs = now;
    } else if (!localHigh && now - edgeMs >= kReleaseMs) {
      localPin = 0;
    }
    return;
  }
  if (!autoFrequency || assumedIndex < 0 || commandBusy || stopRecordingReason) return;
  const int target = pitchToIndex(int(pitchCd) - zeroCd);
  if (target == assumedIndex) return;
  localDirection = target > assumedIndex ? 1 : -1;
  localPin = localDirection > 0 ? kUpPin : kDownPin;
  localHigh = true;
  edgeMs = now;
  digitalWrite(localPin, HIGH);
  logLocal(now, target, localDirection);
}

void startLocal() {
    if (!storageReady || recording || commandBusy.exchange(true)) {
      Serial.println("ERROR storage or controller busy");
      return;
    }
    if (assumedIndex < 0 || !havePitch || millis() - lastPitchMs > kSensorTimeoutMs) {
      Serial.println("ERROR set initial frequency over BLE and check IMU");
      commandBusy = false;
      return;
    }
    logCount = 0;
    runStarted = millis();
    recording = true;
    commandBusy = false;
    Serial.println("RECORDING 30s");
}

constexpr int kRecordButton = 35;
void handleRecordButton() {
  static bool last = false, stable = false;
  static uint32_t changedAt = 0;
  const bool pressed = digitalRead(kRecordButton) == LOW;
  if (pressed != last) {
    last = pressed;
    changedAt = millis();
  }
  if (pressed == stable || millis() - changedAt < 40) return;
  stable = pressed;
  if (!stable) return;
  if (recording) stopRecordingReason = "STOP button";
  else startLocal();
}

void handleSerial() {
  if (!Serial.available()) return;
  const int code = Serial.read();
  if (code == 'R') {
    startLocal();
  } else if (code == '0') {
    IntensityPot::allOff();
    Serial.println("POT both channels -> 0");
  } else if (code == 'I') {
    IntensityPot::printStatus();
  } else if (code == 'X' && recording) {
    stopRecordingReason = "STOP requested";
  } else if (code == 'P' && !recording && storageReady) {
    auto file = LittleFS.open(kRecordingPath, "r");
    if (!file) {
      Serial.println("ERROR no recording");
      return;
    }
    Serial.println("BEGIN latest.csv");
    uint8_t bytes[256];
    while (file.available()) {
      const size_t count = file.read(bytes, sizeof(bytes));
      if (!count) break;
      Serial.write(bytes, count);
    }
    Serial.println("END latest.csv");
  }
}
std::atomic<bool> connected{false}, restartAdvertising{false};

class LinkCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *) override { connected = true; }
  void onDisconnect(BLEServer *) override {
    connected = false;
    restartAdvertising = true;
  }
};
LinkCallbacks callbacks;

class ButtonCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *characteristic) override {
    const auto value = characteristic->getValue();
    if (!connected || value.length() < 4) return;
    const char code = value[0];
    if ((code == 'I' && value.length() == 6) || (code == 'O' && value.length() == 4)) {
      uint32_t request = 0;
      for (size_t i = 0; i < 4; ++i)
        request |= uint32_t(uint8_t(value[i])) << (8 * i);
      potChannel = code == 'I' ? uint8_t(value[4]) : 0xFF;
      potLevel = code == 'I' ? uint8_t(value[5]) : 0;
      potRequest = request;
      return;
    }
    if (recording) return;
    if (value.length() != (code == 'H' ? 5 : 4)) return;
    const uint8_t target = code == 'H' ? uint8_t(value[4]) : 0;
    if (target > kHomePresses) return;
    if (code != 'U' && code != 'D' && code != 'S' && code != 'H' && code != 'Z') return;
    uint32_t request = 0;
    for (size_t i = 0; i < 4; ++i)
      request |= uint32_t(uint8_t(value[i])) << (8 * i);
    if (request == lastCompleted || commandBusy.exchange(true)) return;
    if (recording) { commandBusy = false; return; }
    pendingTarget = code == 'Z' ? 31 : target;
    pendingCommand = request;
  }
};
ButtonCallbacks buttons;

void updateButtons() {
  static uint32_t request = 0, started = 0;
  static int pin = 0, remaining = 0, stepsUp = 0, completedTarget = 0;
  static bool high = false;
  const uint32_t now = millis();
  if (localPin) return;
  if (!connected || restartAdvertising) {
    digitalWrite(kUpPin, LOW);
    digitalWrite(kDownPin, LOW);
    if (request && char(request & 0xff) != 'S') assumedIndex = -1;
    request = 0;
    high = false;
    pendingCommand = 0;
    commandBusy = false;
    return;
  }
  if (!request) {
    request = pendingCommand.exchange(0);
    if (!request) return;
    const char code = char(request & 0xff);
    stepsUp = completedTarget = pendingTarget.exchange(0);
    started = now;
    if (code != 'S') autoFrequency = false;
    if (code == 'Z') {
      zeroSet = havePitch && now - lastPitchMs <= kSensorTimeoutMs;
      if (zeroSet) zeroCd = pitchCd;
    }
    if (code == 'S') {
      if (servoReady && servoAngle < kServoLimit) {
        servoAngle += kServoStep;
        writeServoAngle();
      }
      pin = 0;
      remaining = 0;
      high = false;
    } else {
      pin = code == 'U' ? kUpPin : kDownPin;
      remaining = (code == 'H' || code == 'Z') ? kHomePresses - 1 : 0;
      high = true;
      digitalWrite(pin, HIGH);
    }
    return;
  }
  if (high) {
    if (now - started < kPressMs) return;
    digitalWrite(pin, LOW);
    high = false;
    started = now;
    return;
  }
  if (now - started < kReleaseMs) return;
  if (remaining == 0 && stepsUp > 0) {
    pin = kUpPin;
    remaining = stepsUp;
    stepsUp = 0;
  }
  if (remaining > 0) {
    --remaining;
    high = true;
    started = now;
    digitalWrite(pin, HIGH);
    return;
  }
  const char completedCode = char(request & 0xff);
  if (completedCode == 'H' || completedCode == 'Z') assumedIndex = completedTarget;
  if (completedCode == 'Z') autoFrequency = zeroSet && havePitch && now - lastPitchMs <= kSensorTimeoutMs;
  if (assumedIndex >= 0 && completedCode == 'U') assumedIndex = min(47, assumedIndex + 1);
  if (assumedIndex >= 0 && completedCode == 'D') assumedIndex = max(0, assumedIndex - 1);
  uint8_t result[4];
  memcpy(result, &request, sizeof(result));
  commandResult->setValue(result, sizeof(result));
  lastCompleted = request;
  request = 0;
  commandBusy = false;
  commandResult->notify();
}
void updateIntensity() {
  static uint32_t awaitingAck = 0;
  if (!connected || restartAdvertising) {
    IntensityPot::allOff();
    awaitingAck = 0;
  } else if (const uint32_t request = potRequest.exchange(0)) {
    const uint8_t channel = potChannel, level = potLevel;
    bool accepted = true;
    if (channel == 0xFF) IntensityPot::allOff();
    else accepted = IntensityPot::setTarget(channel, level);
    // A refused level (fault, bad channel) gets no ack, so the dashboard reports it.
    awaitingAck = accepted ? request : 0;
  }
  IntensityPot::update();
  if (awaitingAck && IntensityPot::settled()) {
    uint8_t result[4];
    memcpy(result, &awaitingAck, sizeof(result));
    commandResult->setValue(result, sizeof(result));
    commandResult->notify();
    awaitingAck = 0;
  }
}

constexpr size_t kRvcPacketSize = 19;

uint8_t packet[kRvcPacketSize];
size_t packetPosition = 0;
uint32_t uartErrors = 0;
uint32_t missingPackets = 0;
uint8_t previousIndex = 0;
bool havePreviousIndex = false;

void emitSample() {
  uint8_t checksum = 0;
  for (size_t i = 2; i < 18; ++i) checksum += packet[i];
  if (checksum != packet[18]) {
    ++uartErrors;
    return;
  }

  const uint8_t index = packet[2];
  if (havePreviousIndex) {
    const uint8_t delta = static_cast<uint8_t>(index - previousIndex);
    if (delta > 1 && delta < 128) missingPackets += delta - 1;
  }
  previousIndex = index;
  havePreviousIndex = true;

  const uint16_t rawPitch = uint16_t(packet[6]) << 8 | packet[5];
  pitchCd = int16_t(rawPitch);
  lastPitchMs = millis();
  havePitch = true;
  if (recording) logLocal(lastPitchMs, pitchToIndex(int(pitchCd) - zeroCd), 0);
  if (!connected) return;
  // v1, device ms, index, raw yaw/pitch/roll in centidegrees, sensor counters.
  // ESP32 and RVC both use little endian. One sample per notification.
  uint8_t frame[20] = {1};
  const uint32_t now = millis();
  memcpy(frame + 1, &now, 4);
  memcpy(frame + 5, packet + 2, 7);
  memcpy(frame + 12, &missingPackets, 4);
  memcpy(frame + 16, &uartErrors, 4);
  samples->setValue(frame, sizeof(frame));
  samples->notify();
}

void consumeImuByte(uint8_t value) {
  if (packetPosition == 0) {
    if (value == 0xAA) packet[packetPosition++] = value;
    return;
  }

  if (packetPosition == 1) {
    if (value == 0xAA) {
      packet[packetPosition++] = value;
    } else {
      packetPosition = (value == 0xAA) ? 1 : 0;
    }
    return;
  }

  packet[packetPosition++] = value;
  if (packetPosition == kRvcPacketSize) {
    emitSample();
    packetPosition = 0;
  }
}
} // namespace

void setup() {
  Serial.begin(115200);
  IntensityPot::begin();  // First: holds both channels at minimum.
  pinMode(kRecordButton, INPUT);
  storageReady = LittleFS.begin(false);
  if (!storageReady) Serial.println("ERROR LittleFS not mounted");
  servoReady = ledcAttach(kServoPin, 50, kServoResolution);
  if (servoReady) writeServoAngle();
  pinMode(kUpPin, OUTPUT);
  pinMode(kDownPin, OUTPUT);
  digitalWrite(kUpPin, LOW);
  digitalWrite(kDownPin, LOW);
  AngleDisplay::begin();
  BLEDevice::init("LILYGO-IMU");
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(&callbacks);
  BLEService *service = server->createService(serviceId);
  samples = service->createCharacteristic(sampleId, BLECharacteristic::PROPERTY_NOTIFY);
#if defined(CONFIG_BLUEDROID_ENABLED)
  samples->addDescriptor(new BLE2902());
#endif
  auto *command = service->createCharacteristic(commandId, BLECharacteristic::PROPERTY_WRITE);
  command->setCallbacks(&buttons);
  commandResult = service->createCharacteristic("980fc323-99a6-45dd-a1ef-80531b125b50", BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
#if defined(CONFIG_BLUEDROID_ENABLED)
  commandResult->addDescriptor(new BLE2902());
#endif
  commandResult->setValue("idle");
  service->start();
  BLEAdvertising *advertising = BLEDevice::getAdvertising();
  advertising->addServiceUUID(serviceId);
  advertising->setScanResponse(true);
  Serial1.setRxBufferSize(2048);
  Serial1.begin(kImuBaud, SERIAL_8N1, kImuRxPin, -1);
  BLEDevice::startAdvertising();
}

void loop() {
  handleRecordButton();
  handleSerial();
  updateLocal();
  updateButtons();
  updateIntensity();
  if (restartAdvertising.exchange(false)) BLEDevice::startAdvertising();
  while (Serial1.available() > 0) {
    const int value = Serial1.read();
    if (value < 0) break;
    consumeImuByte(value);
  }
  AngleDisplay::update(zeroSet && havePitch && millis() - lastPitchMs <= kSensorTimeoutMs,
                       int(pitchCd) - zeroCd);
  delay(1);
}
