#pragma once
#include <Arduino.h>
#include <SPI.h>

// TTGO T-Display 1.14-inch ST7789, portrait orientation.
namespace AngleDisplay {
constexpr int kCs = 5, kDc = 16, kReset = 23, kBacklight = 4;
constexpr int kWidth = 135, kHeight = 240;
constexpr int kXOffset = 52, kYOffset = 40;
constexpr int kScale = 4, kTextHeight = 7 * kScale;

void command(uint8_t code, const uint8_t *data = nullptr, size_t length = 0) {
  digitalWrite(kDc, LOW);
  SPI.transfer(code);
  if (length) {
    digitalWrite(kDc, HIGH);
    SPI.writeBytes(data, length);
  }
}

void beginTransfer() {
  SPI.beginTransaction(SPISettings(20000000, MSBFIRST, SPI_MODE0));
  digitalWrite(kCs, LOW);
}

void endTransfer() {
  digitalWrite(kCs, HIGH);
  SPI.endTransaction();
}

void setWindow(int x, int y, int width, int height) {
  const int x0 = x + kXOffset, x1 = x0 + width - 1;
  const int y0 = y + kYOffset, y1 = y0 + height - 1;
  const uint8_t columns[] = {uint8_t(x0 >> 8), uint8_t(x0),
                             uint8_t(x1 >> 8), uint8_t(x1)};
  const uint8_t rows[] = {uint8_t(y0 >> 8), uint8_t(y0),
                          uint8_t(y1 >> 8), uint8_t(y1)};
  command(0x2A, columns, sizeof(columns));
  command(0x2B, rows, sizeof(rows));
  command(0x2C);
  digitalWrite(kDc, HIGH);
}

void begin() {
  for (int pin : {kCs, kDc, kReset, kBacklight}) pinMode(pin, OUTPUT);
  digitalWrite(kCs, HIGH);
  digitalWrite(kBacklight, LOW);
  digitalWrite(kReset, HIGH);
  delay(10);
  digitalWrite(kReset, LOW);
  delay(20);
  digitalWrite(kReset, HIGH);
  delay(120);
  SPI.begin(18, -1, 19, kCs);

  beginTransfer();
  command(0x11);  // Sleep out.
  endTransfer();
  delay(120);
  const uint8_t colorMode = 0x55;  // RGB565.
  const uint8_t orientation = 0;
  beginTransfer();
  command(0x3A, &colorMode, 1);
  command(0x36, &orientation, 1);
  command(0x21);  // Display inversion required by this panel.
  command(0x13);
  setWindow(0, 0, kWidth, kHeight);
  uint8_t black[kWidth * 2] = {};
  for (int row = 0; row < kHeight; ++row) SPI.writeBytes(black, sizeof(black));
  command(0x29);
  endTransfer();
  digitalWrite(kBacklight, HIGH);
}

uint8_t glyphRow(char c, int row) {
  static constexpr uint8_t digits[10][7] = {
    {14,17,19,21,25,17,14}, {4,12,4,4,4,4,14},
    {14,17,1,2,4,8,31},    {30,1,1,14,1,1,30},
    {2,6,10,18,31,2,2},    {31,16,16,30,1,1,30},
    {14,16,16,30,17,17,14},{31,1,2,4,8,8,8},
    {14,17,17,14,17,17,14},{14,17,17,15,1,1,14},
  };
  static constexpr uint8_t degree[] = {6,9,9,6,0,0,0};
  if (c >= '0' && c <= '9') return digits[c - '0'][row];
  if (c == '-') return row == 3 ? 14 : 0;
  if (c == '.') return row == 6 ? 4 : 0;
  if (c == 'o') return degree[row];
  return 0;
}

void update(bool valid, int relativePitchCd) {
  static uint32_t lastRefresh = 0;
  static int lastDisplayed = INT32_MIN + 1;
  const uint32_t now = millis();
  if (now - lastRefresh < 100) return;
  lastRefresh = now;
  const int tenths = valid ? (relativePitchCd + (relativePitchCd < 0 ? -5 : 5)) / 10 : INT32_MIN;
  if (tenths == lastDisplayed) return;
  lastDisplayed = tenths;

  char label[12];
  if (valid) {
    const int magnitude = abs(tenths);
    snprintf(label, sizeof(label), "%s%d.%do", tenths < 0 ? "-" : "",
             magnitude / 10, magnitude % 10);
  } else {
    snprintf(label, sizeof(label), "--");
  }
  // Two bytes per RGB565 pixel. White and black have equal high/low bytes.
  uint8_t scanLine[kWidth * 2];
  const int glyphCount = strlen(label);
  // Seven characters fit with tighter spacing when the sign is visible.
  const int scale = glyphCount > 5 ? 3 : kScale;
  const int cellWidth = 6 * scale;
  const int textX = (kWidth - glyphCount * cellWidth + scale) / 2;
  beginTransfer();
  setWindow(0, (kHeight - kTextHeight) / 2, kWidth, kTextHeight);
  for (int y = 0; y < kTextHeight; ++y) {
    memset(scanLine, 0, sizeof(scanLine));
    const int glyphY = (y - (kTextHeight - 7 * scale) / 2);
    if (glyphY >= 0 && glyphY < 7 * scale) {
      for (int i = 0; i < glyphCount; ++i) {
        const uint8_t mask = glyphRow(label[i], glyphY / scale);
        for (int col = 0; col < 5; ++col) {
          if (!(mask & (16 >> col))) continue;
          memset(scanLine + 2 * (textX + i * cellWidth + col * scale), 0xFF, 2 * scale);
        }
      }
    }
    SPI.writeBytes(scanLine, sizeof(scanLine));
  }
  endTransfer();
}
} // namespace AngleDisplay
