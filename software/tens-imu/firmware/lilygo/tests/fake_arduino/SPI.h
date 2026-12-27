#pragma once
#include "Arduino.h"
constexpr int HSPI = 2, MSBFIRST = 1, SPI_MODE0 = 0;
struct SPISettings { SPISettings(uint32_t, int, int) {} };
struct SPIClass {
  explicit SPIClass(int) {}
  void begin(int, int, int, int) {}
  void beginTransaction(SPISettings) {}
  void endTransaction() {}
  uint16_t transfer16(uint16_t word);
};
